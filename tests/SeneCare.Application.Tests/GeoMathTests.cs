using SeneCare.Application.Maps;

namespace SeneCare.Application.Tests;

/// <summary>The route is recomputed only when the technician leaves it by more than 80 m (OpenRouteService quota).</summary>
public sealed class GeoMathTests
{
    // A straight road in Ouakam, about 1.1 km west → east.
    private static readonly IReadOnlyList<double[]> Road = [[-17.4950, 14.7200], [-17.4850, 14.7200]];

    [Fact]
    public void A_point_on_the_road_is_on_it_and_one_200_m_away_is_off()
    {
        Assert.True(GeoMath.DistanceToLineMeters(14.7200, -17.4900, Road) < 1);
        var off = GeoMath.DistanceToLineMeters(14.7218, -17.4900, Road); // 0.0018° north ≈ 200 m
        Assert.InRange(off, 180, 220);
        Assert.True(off > TechnicianRoute.OffRouteMeters);
    }

    [Fact]
    public void Beyond_the_end_the_distance_is_to_the_last_point()
    {
        var beyond = GeoMath.DistanceToLineMeters(14.7200, -17.4800, Road);
        Assert.InRange(beyond, GeoMath.DistanceMeters(14.7200, -17.4800, 14.7200, -17.4850) - 1, GeoMath.DistanceMeters(14.7200, -17.4800, 14.7200, -17.4850) + 1);
        Assert.Equal(double.MaxValue, GeoMath.DistanceToLineMeters(14.72, -17.49, []));
    }
}
