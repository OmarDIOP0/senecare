using SeneCare.Domain.Common;
using SeneCare.Domain.Locations;

namespace SeneCare.Domain.Tests;

public sealed class PlaceAreaTests
{
    private static readonly GeoPoint Almadies = new(14.7456, -17.5130);

    [Fact]
    public void The_most_precise_centre_wins_with_its_radius()
    {
        var commune = new GeoPoint(14.75, -17.51);
        Assert.Equal(PlaceArea.NeighborhoodRadiusKm, PlaceArea.Of(Almadies, commune, null)!.RadiusKm);
        Assert.Equal(PlaceArea.CommuneRadiusKm, PlaceArea.Of(null, commune, null)!.RadiusKm);
        Assert.Equal(PlaceArea.RegionRadiusKm, PlaceArea.Of(null, null, commune)!.RadiusKm);
        Assert.Null(PlaceArea.Of(null, null, null));
    }

    [Fact]
    public void Distances_and_the_senegal_box()
    {
        var plateau = new GeoPoint(14.6928, -17.4467);
        Assert.InRange(PlaceArea.DistanceKm(Almadies, plateau), 8, 10);
        Assert.True(PlaceArea.Of(Almadies, null, null)!.Contains(new GeoPoint(14.74, -17.50)));
        Assert.False(PlaceArea.Of(Almadies, null, null)!.Contains(new GeoPoint(16.0179, -16.4896)));

        Assert.True(PlaceArea.InSenegal(Almadies));
        Assert.True(PlaceArea.InSenegal(new GeoPoint(12.58, -16.27)));
        Assert.False(PlaceArea.InSenegal(new GeoPoint(10.9, 106.6)));
    }
}
