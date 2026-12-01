using Microsoft.EntityFrameworkCore;
using SeneCare.Application.Abstractions;
using SeneCare.Application.Technicians;
using SeneCare.Domain.Requests;

namespace SeneCare.Application.Maps;

/// <summary>Map settings (« Map » section): the vector style, swappable later for our own Senegal PMTiles.</summary>
public sealed class MapOptions
{
    public const string SectionName = "Map";

    public string StyleUrl { get; set; } = "https://tiles.openfreemap.org/styles/positron";
}

/// <summary>An address found by the search, or the address of a point.</summary>
public sealed record GeoResult(string Label, double Latitude, double Longitude);

/// <summary>A route: [longitude, latitude] points, length in metres, driving time in seconds.</summary>
public sealed record RoutePlan(IReadOnlyList<double[]> Coordinates, double DistanceMeters, double DurationSeconds);

/// <summary>Address search and reverse geocoding (Nominatim), called by the server only, limited to Senegal.</summary>
public interface IGeocoder
{
    Task<IReadOnlyList<GeoResult>> SearchAsync(string text, CancellationToken cancellationToken = default);

    Task<GeoResult?> ReverseAsync(double latitude, double longitude, CancellationToken cancellationToken = default);
}

/// <summary>Routes (OpenRouteService). The API key never leaves the server.</summary>
public interface IRouting
{
    bool IsConfigured { get; }

    /// <summary>Null when the service is not configured, does not answer or finds no route.</summary>
    Task<RoutePlan?> RouteAsync(double fromLatitude, double fromLongitude, double toLatitude, double toLongitude, CancellationToken cancellationToken = default);
}

/// <summary>Last route computed per request (memory only), so the quota is spent sparingly.</summary>
public interface IRouteMemory
{
    (RoutePlan Plan, DateTimeOffset At)? Get(Guid requestId);

    void Set(Guid requestId, RoutePlan plan, DateTimeOffset at);
}

/// <summary>
/// The technician's route to the home, for the customer following the request. Recomputed only when the technician
/// is more than 80 m off the known route, or when it is more than 2 minutes old (never more than once per 20 s).
/// </summary>
public sealed class TechnicianRoute(IApplicationDbContext db, PositionSharing sharing, IRouting routing, IRouteMemory memory, TimeProvider clock)
{
    public const double OffRouteMeters = 80;
    public static readonly TimeSpan MaxAge = TimeSpan.FromMinutes(2);
    public static readonly TimeSpan MinInterval = TimeSpan.FromSeconds(20);

    public async Task<RoutePlan?> HandleAsync(Guid userId, Guid requestId, CancellationToken cancellationToken = default)
    {
        var (allowed, position) = await sharing.FollowAsync(userId, requestId, cancellationToken);
        if (!allowed || position is null || !routing.IsConfigured)
        {
            return null;
        }

        var home = await (
                from r in db.ServiceRequests
                join p in db.Properties on r.PropertyId equals p.Id
                where r.Id == requestId && r.Status == RequestStatus.OnTheWay
                select p.Address.Location)
            .AsNoTracking()
            .FirstOrDefaultAsync(cancellationToken);
        if (home is null)
        {
            return null;
        }

        var now = clock.GetUtcNow();
        if (memory.Get(requestId) is { } known)
        {
            var age = now - known.At;
            var onRoute = GeoMath.DistanceToLineMeters(position.Latitude, position.Longitude, known.Plan.Coordinates) <= OffRouteMeters;
            if (age < MinInterval || (onRoute && age < MaxAge))
            {
                return known.Plan;
            }
        }

        var plan = await routing.RouteAsync(position.Latitude, position.Longitude, home.Latitude, home.Longitude, cancellationToken);
        if (plan is null)
        {
            return memory.Get(requestId)?.Plan;
        }

        memory.Set(requestId, plan, now);
        return plan;
    }
}

/// <summary>Small distance helpers (metres, WGS 84).</summary>
public static class GeoMath
{
    private const double EarthRadius = 6_371_000;

    public static double DistanceMeters(double lat1, double lng1, double lat2, double lng2)
    {
        static double Rad(double d) => d * Math.PI / 180;
        var dLat = Rad(lat2 - lat1);
        var dLng = Rad(lng2 - lng1);
        var h = (Math.Sin(dLat / 2) * Math.Sin(dLat / 2)) + (Math.Cos(Rad(lat1)) * Math.Cos(Rad(lat2)) * Math.Sin(dLng / 2) * Math.Sin(dLng / 2));
        return 2 * EarthRadius * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    /// <summary>Distance from a point to a polyline of [longitude, latitude] points (flat projection: short distances).</summary>
    public static double DistanceToLineMeters(double latitude, double longitude, IReadOnlyList<double[]> line)
    {
        ArgumentNullException.ThrowIfNull(line);
        if (line.Count == 0)
        {
            return double.MaxValue;
        }

        var kx = Math.Cos(latitude * Math.PI / 180) * EarthRadius * Math.PI / 180;
        var ky = EarthRadius * Math.PI / 180;
        var best = double.MaxValue;
        for (var i = 0; i < line.Count; i++)
        {
            var ax = (line[i][0] - longitude) * kx;
            var ay = (line[i][1] - latitude) * ky;
            if (i + 1 == line.Count)
            {
                best = Math.Min(best, Math.Sqrt((ax * ax) + (ay * ay)));
                break;
            }

            var bx = (line[i + 1][0] - longitude) * kx;
            var by = (line[i + 1][1] - latitude) * ky;
            var dx = bx - ax;
            var dy = by - ay;
            var length = (dx * dx) + (dy * dy);
            var t = length == 0 ? 0 : Math.Clamp(-((ax * dx) + (ay * dy)) / length, 0, 1);
            var px = ax + (t * dx);
            var py = ay + (t * dy);
            best = Math.Min(best, Math.Sqrt((px * px) + (py * py)));
        }

        return best;
    }
}
