using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SeneCare.Application.Maps;

namespace SeneCare.Infrastructure.Maps;

/// <summary>OpenRouteService settings: the key in user-secrets / appsettings.Server.json, never in the repository.</summary>
public sealed class OpenRouteServiceOptions
{
    public const string SectionName = "OpenRouteService";

    /// <summary>api.openrouteservice.org was shut down on 24/11/2026 (HTTP 410): the service lives at api.heigit.org.</summary>
    public Uri BaseUrl { get; set; } = new("https://api.heigit.org/openrouteservice/");

    public string? ApiKey { get; set; }

    /// <summary>« driving-car » (car, scooter, motorbike); ORS has no motorbike profile and « cycling-regular » runs at bicycle speed.</summary>
    public string Profile { get; set; } = "driving-car";
}

/// <summary>Nominatim settings: its usage policy asks for an identifying User-Agent and at most one request per second.</summary>
public sealed class GeocodingOptions
{
    public const string SectionName = "Geocoding";

    public Uri BaseUrl { get; set; } = new("https://nominatim.openstreetmap.org/");

    public string UserAgent { get; set; } = "SeneCare/1.0 (+https://senecare.net)";
}

/// <summary>Directions from OpenRouteService (GeoJSON), key sent in the Authorization header (never in a URL or log).</summary>
public sealed partial class OpenRouteServiceRouting(HttpClient http, IOptions<OpenRouteServiceOptions> options, ILogger<OpenRouteServiceRouting> logger) : IRouting
{
    public bool IsConfigured => !string.IsNullOrWhiteSpace(options.Value.ApiKey);

    public async Task<RoutePlan?> RouteAsync(double fromLatitude, double fromLongitude, double toLatitude, double toLongitude, CancellationToken cancellationToken = default)
    {
        if (!IsConfigured)
        {
            return null;
        }

        try
        {
            using var message = new HttpRequestMessage(HttpMethod.Post, new Uri($"v2/directions/{Uri.EscapeDataString(options.Value.Profile)}/geojson", UriKind.Relative))
            {
                Content = JsonContent.Create(new { coordinates = new[] { new[] { fromLongitude, fromLatitude }, new[] { toLongitude, toLatitude } } }),
            };
            message.Headers.TryAddWithoutValidation("Authorization", options.Value.ApiKey);
            using var response = await http.SendAsync(message, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                LogFailed(logger, (int)response.StatusCode);
                return null;
            }

            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            var feature = document.RootElement.GetProperty("features")[0];
            var summary = feature.GetProperty("properties").GetProperty("summary");
            var coordinates = feature.GetProperty("geometry").GetProperty("coordinates").EnumerateArray()
                .Select(p => new[] { Math.Round(p[0].GetDouble(), 6), Math.Round(p[1].GetDouble(), 6) })
                .ToList();
            return new RoutePlan(
                coordinates,
                summary.TryGetProperty("distance", out var distance) ? distance.GetDouble() : 0,
                summary.TryGetProperty("duration", out var duration) ? duration.GetDouble() : 0);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or IndexOutOfRangeException or InvalidOperationException)
        {
            LogUnavailable(logger, ex.GetType().Name);
            return null;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "OpenRouteService answered {Status}")]
    private static partial void LogFailed(ILogger logger, int status);

    [LoggerMessage(Level = LogLevel.Warning, Message = "OpenRouteService unavailable ({Error})")]
    private static partial void LogUnavailable(ILogger logger, string error);
}

/// <summary>
/// Nominatim (OpenStreetMap) search and reverse geocoding, Senegal only, in French. One request per second at most for
/// the whole site (usage policy), answers kept a day in memory.
/// </summary>
public sealed partial class NominatimGeocoder(HttpClient http, IMemoryCache cache, TimeProvider clock, ILogger<NominatimGeocoder> logger) : IGeocoder
{
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static DateTimeOffset _lastCall = DateTimeOffset.MinValue;
    private static readonly TimeSpan Keep = TimeSpan.FromDays(1);

    public async Task<IReadOnlyList<GeoResult>> SearchAsync(string text, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(text);
        var query = text.Trim();
        if (query.Length < 3)
        {
            return [];
        }

        var key = "geo:search:" + query.ToLowerInvariant();
        if (cache.TryGetValue(key, out IReadOnlyList<GeoResult>? known) && known is not null)
        {
            return known;
        }

        var url = $"search?format=jsonv2&addressdetails=1&countrycodes=sn&limit=5&accept-language=fr&q={Uri.EscapeDataString(query)}";
        using var document = await GetAsync(url, cancellationToken);
        if (document is null)
        {
            return [];
        }

        var results = document.RootElement.EnumerateArray()
            .Select(e => new GeoResult(Label(e), Number(e, "lat"), Number(e, "lon")))
            .ToList();
        cache.Set(key, (IReadOnlyList<GeoResult>)results, Keep);
        return results;
    }

    public async Task<GeoResult?> ReverseAsync(double latitude, double longitude, CancellationToken cancellationToken = default)
    {
        // Rounded to about 10 m: the same spot asked twice costs one call.
        var lat = Math.Round(latitude, 4);
        var lng = Math.Round(longitude, 4);
        var key = string.Create(CultureInfo.InvariantCulture, $"geo:reverse:{lat}:{lng}");
        if (cache.TryGetValue(key, out GeoResult? known))
        {
            return known;
        }

        var url = string.Create(CultureInfo.InvariantCulture, $"reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=fr&lat={lat}&lon={lng}");
        using var document = await GetAsync(url, cancellationToken);
        if (document is null || !document.RootElement.TryGetProperty("display_name", out _) || Label(document.RootElement) is not { Length: > 0 } label)
        {
            return null;
        }

        var result = new GeoResult(label, lat, lng);
        cache.Set(key, result, Keep);
        return result;
    }

    private async Task<JsonDocument?> GetAsync(string url, CancellationToken cancellationToken)
    {
        await Gate.WaitAsync(cancellationToken);
        try
        {
            var wait = _lastCall + TimeSpan.FromSeconds(1.1) - clock.GetUtcNow();
            if (wait > TimeSpan.Zero)
            {
                await Task.Delay(wait, clock, cancellationToken);
            }

            _lastCall = clock.GetUtcNow();
            using var response = await http.GetAsync(new Uri(url, UriKind.Relative), cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                LogFailed(logger, (int)response.StatusCode);
                return null;
            }

            return await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            LogUnavailable(logger, ex.GetType().Name);
            return null;
        }
        finally
        {
            Gate.Release();
        }
    }

    private static double Number(JsonElement element, string name) =>
        double.Parse(element.GetProperty(name).GetString() ?? "0", CultureInfo.InvariantCulture);

    /// <summary>
    /// « Rue OKM-12, Ouakam, Dakar »: street (with its number), neighbourhood, town — from the address details; else the
    /// first parts of the full name, without the country.
    /// </summary>
    private static string Label(JsonElement element)
    {
        if (element.TryGetProperty("address", out var address))
        {
            string? Part(params string[] keys) =>
                keys.Select(k => address.TryGetProperty(k, out var v) ? v.GetString() : null).FirstOrDefault(v => !string.IsNullOrWhiteSpace(v));
            var street = Part("road", "pedestrian", "footway", "residential");
            var number = Part("house_number");
            // The place found (« Ouakam », a school, a mosque…) first, then its street, neighbourhood and town.
            var place = element.TryGetProperty("name", out var n) && !string.IsNullOrWhiteSpace(n.GetString()) ? n.GetString() : null;
            var parts = new[]
            {
                place,
                street is null ? null : number is null ? street : $"{number} {street}",
                Part("neighbourhood", "quarter", "suburb", "city_district", "hamlet"),
                Part("city", "town", "village", "municipality"),
            }.Where(p => p is not null).Distinct(StringComparer.OrdinalIgnoreCase).Take(3).ToList();
            if (parts.Count >= 2)
            {
                return string.Join(", ", parts);
            }
        }

        return element.TryGetProperty("display_name", out var name) ? Short(name.GetString()) : string.Empty;
    }

    /// <summary>« Rue 10, Ouakam, Dakar, …, Sénégal » → the first three parts, without the country.</summary>
    private static string Short(string? displayName) =>
        string.Join(", ", (displayName ?? string.Empty).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Where(p => !p.Equals("Sénégal", StringComparison.OrdinalIgnoreCase) && !p.All(char.IsDigit))
            .Take(3));

    [LoggerMessage(Level = LogLevel.Warning, Message = "Nominatim answered {Status}")]
    private static partial void LogFailed(ILogger logger, int status);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Nominatim unavailable ({Error})")]
    private static partial void LogUnavailable(ILogger logger, string error);
}

/// <summary>Last route per request, in memory (a few kilobytes each; forgotten after 30 minutes).</summary>
public sealed class MemoryRouteMemory(TimeProvider clock) : IRouteMemory
{
    private readonly ConcurrentDictionary<Guid, (RoutePlan Plan, DateTimeOffset At)> _routes = new();

    public (RoutePlan Plan, DateTimeOffset At)? Get(Guid requestId)
    {
        if (!_routes.TryGetValue(requestId, out var route))
        {
            return null;
        }

        if (clock.GetUtcNow() - route.At <= TimeSpan.FromMinutes(30))
        {
            return route;
        }

        _routes.TryRemove(requestId, out _);
        return null;
    }

    public void Set(Guid requestId, RoutePlan plan, DateTimeOffset at) => _routes[requestId] = (plan, at);
}
