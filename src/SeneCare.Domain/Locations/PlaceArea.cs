using SeneCare.Domain.Common;

namespace SeneCare.Domain.Locations;

/// <summary>
/// Where a home of a neighborhood can be: around the best known centre (neighborhood, else commune, else region),
/// within a radius that grows with how rough that centre is. A GPS pin outside is refused (a phone or a browser can
/// report a position on another continent).
/// </summary>
public sealed record PlaceArea(GeoPoint Center, double RadiusKm, int Zoom)
{
    public const double NeighborhoodRadiusKm = 8;

    public const double CommuneRadiusKm = 20;

    public const double RegionRadiusKm = 150;

    private const double EarthRadiusKm = 6371;

    /// <summary>The most precise area known, or null (only the Senegal check applies then).</summary>
    public static PlaceArea? Of(GeoPoint? neighborhood, GeoPoint? commune, GeoPoint? region) =>
        neighborhood is not null ? new PlaceArea(neighborhood, NeighborhoodRadiusKm, 15)
        : commune is not null ? new PlaceArea(commune, CommuneRadiusKm, 13)
        : region is not null ? new PlaceArea(region, RegionRadiusKm, 10)
        : null;

    public bool Contains(GeoPoint point) => DistanceKm(Center, point) <= RadiusKm;

    /// <summary>Great-circle distance (haversine).</summary>
    public static double DistanceKm(GeoPoint a, GeoPoint b)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        static double Rad(double degrees) => degrees * Math.PI / 180;
        var dLat = Rad(b.Latitude - a.Latitude);
        var dLng = Rad(b.Longitude - a.Longitude);
        var h = (Math.Sin(dLat / 2) * Math.Sin(dLat / 2))
            + (Math.Cos(Rad(a.Latitude)) * Math.Cos(Rad(b.Latitude)) * Math.Sin(dLng / 2) * Math.Sin(dLng / 2));
        return 2 * EarthRadiusKm * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    /// <summary>Rough box around Senegal (with a small margin): anything outside is certainly not a covered home.</summary>
    public static bool InSenegal(GeoPoint point)
    {
        ArgumentNullException.ThrowIfNull(point);
        return point.Latitude is >= 12.2 and <= 16.8 && point.Longitude is >= -17.7 and <= -11.2;
    }
}
