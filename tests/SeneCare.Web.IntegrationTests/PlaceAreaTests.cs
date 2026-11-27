using System.Net;
using Microsoft.EntityFrameworkCore;
using SeneCare.Testing;

namespace SeneCare.Web.IntegrationTests;

/// <summary>
/// The map follows the chosen neighborhood, and a pin far from it (or outside Senegal) is refused: the technician
/// must find the house.
/// </summary>
[Collection(WebAppTestGroup.Name)]
public sealed class PlaceAreaTests(WebAppFixture app)
{
    private static readonly byte[] Png = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==");

    [DatabaseFact]
    public async Task Seeded_neighborhoods_have_a_centre_and_the_search_gives_it_to_the_map()
    {
        await using (var db = app.Database.CreateContext())
        {
            var almadies = await db.Neighborhoods.SingleAsync(n => n.Name == "Almadies");
            Assert.NotNull(almadies.Center);
            Assert.InRange(almadies.Center!.Latitude, 14.6, 14.9);
            Assert.InRange(almadies.Center.Longitude, -17.6, -17.3);
        }

        var html = await app.CreateClient().GetStringAsync("/quartiers/recherche?q=almadies&field=NeighborhoodId");
        Assert.Contains("data-area-lat=\"14.", html, StringComparison.Ordinal);
        Assert.Contains("data-area-lng=\"-17.", html, StringComparison.Ordinal);
    }

    [DatabaseFact]
    public async Task A_pin_far_from_the_neighborhood_or_abroad_is_refused()
    {
        Guid almadies;
        await using (var db = app.Database.CreateContext())
        {
            almadies = await db.Neighborhoods.Where(n => n.Name == "Almadies").Select(n => n.Id).SingleAsync();
        }

        var customer = app.CreateClient();
        await customer.SignInAsync(app.Messages, TestData.NewPhone());
        await customer.SubmitAsync("/inscription", "/inscription", new Dictionary<string, string>
        {
            ["FullName"] = "Awa Ndiaye", ["Profile"] = "Household", ["AcceptsPrivacyPolicy"] = "true",
        });

        // Saint-Louis is 200 km away; the second point is in Viet Nam (a browser can report that).
        foreach (var (lat, lng) in new[] { ("16.0179", "-16.4896"), ("10.9", "106.6") })
        {
            var name = "Maison " + Guid.NewGuid().ToString("N")[..6];
            var refused = await AddHomeAsync(customer, name, almadies, lat, lng);
            Assert.Equal(HttpStatusCode.OK, refused.StatusCode);
            Assert.Contains("loin du quartier choisi", await refused.Content.ReadAsStringAsync(), StringComparison.Ordinal);
            await using var db = app.Database.CreateContext();
            Assert.False(await db.Properties.AnyAsync(p => p.Name == name));
        }

        var accepted = await AddHomeAsync(customer, "Maison " + Guid.NewGuid().ToString("N")[..6], almadies, "14.7456", "-17.5130");
        Assert.Equal(HttpStatusCode.Redirect, accepted.StatusCode);
    }

    private static async Task<HttpResponseMessage> AddHomeAsync(HttpClient client, string name, Guid neighborhoodId, string lat, string lng) =>
        await client.SubmitMultipartAsync("/logements/nouveau", "/logements/nouveau", new Dictionary<string, string>
        {
            ["Kind"] = "House",
            ["Name"] = name,
            ["NeighborhoodId"] = neighborhoodId.ToString(),
            ["Latitude"] = lat,
            ["Longitude"] = lng,
        }, [("photos", "facade.png", Png)]);
}
