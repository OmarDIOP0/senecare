using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using SeneCare.Application.Maps;
using SeneCare.Application.Requests;
using SeneCare.Application.Technicians;
using SeneCare.Infrastructure.Identity;
using SeneCare.Web.Hubs;

namespace SeneCare.Web.Controllers;

/// <summary>
/// The maps' server side (js/senemap.js): address search, address of a point, technician route. The OpenRouteService
/// key and the Nominatim calls stay here; the browser only talks to SENECARE.
/// </summary>
[Authorize(Policy = Policies.Authenticated)]
[Route("/api")]
public sealed class MapApiController(IGeocoder geocoder) : Controller
{
    [HttpGet("geocode")]
    public async Task<IActionResult> Search(string? q, CancellationToken cancellationToken)
    {
        var results = await geocoder.SearchAsync(q ?? string.Empty, cancellationToken);
        return Json(results.Select(r => new { label = r.Label, lat = r.Latitude, lng = r.Longitude }));
    }

    [HttpGet("geocode/inverse")]
    public async Task<IActionResult> Reverse(string? lat, string? lng, CancellationToken cancellationToken)
    {
        if (Coordinate(lat) is not { } latitude || Coordinate(lng) is not { } longitude)
        {
            return BadRequest();
        }

        var result = await geocoder.ReverseAsync(latitude, longitude, cancellationToken);
        return result is null ? NoContent() : Json(new { label = result.Label });
    }

    /// <summary>The technician's route to the home, for the customer following the request (null: no route yet).</summary>
    [HttpGet("route")]
    public async Task<IActionResult> Route(Guid request, [FromServices] TechnicianRoute route, CancellationToken cancellationToken)
    {
        var plan = await route.HandleAsync(User.GetUserId()!.Value, request, cancellationToken);
        return plan is null
            ? NoContent()
            : Json(new { coordinates = plan.Coordinates, distance = Math.Round(plan.DistanceMeters), duration = Math.Round(plan.DurationSeconds) });
    }

    /// <summary>
    /// Development only: moves a fake technician (the « en route » request of the signed-in customer) along a path,
    /// as the technician's phone would.
    /// </summary>
    [HttpPost("dev/position")]
    public async Task<IActionResult> FakePosition(
        Guid request,
        string? lat,
        string? lng,
        [FromServices] IWebHostEnvironment environment,
        [FromServices] RequestQueries queries,
        [FromServices] ILivePositions positions,
        [FromServices] IHubContext<TrackingHub> hub,
        [FromServices] TimeProvider clock,
        CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment() || Coordinate(lat) is not { } latitude || Coordinate(lng) is not { } longitude
            || await queries.DetailAsync(User.GetUserId()!.Value, request, cancellationToken) is null)
        {
            return NotFound();
        }

        var position = new LivePosition(latitude, longitude, clock.GetUtcNow());
        positions.Set(request, position);
        await hub.Clients.Group(TrackingHub.Group(request)).SendAsync("position", latitude, longitude, position.At, cancellationToken);
        return NoContent();
    }

    private static double? Coordinate(string? value) =>
        double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number) && double.IsFinite(number) ? number : null;
}
