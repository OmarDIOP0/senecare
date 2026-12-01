using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Localization;
using SeneCare.Application.Abstractions;
using SeneCare.Application.Development;
using SeneCare.Application.Media;
using SeneCare.Application.Payments;
using SeneCare.Application.Properties;
using SeneCare.Application.Requests;
using SeneCare.Application.Subscriptions;
using SeneCare.Domain.Common;
using SeneCare.Infrastructure.Identity;
using SeneCare.Web.Infrastructure;
using SeneCare.Web.Localization;
using SeneCare.Web.ViewModels;

namespace SeneCare.Web.Controllers;

/// <summary>« Mes logements »: list, add (map + landmark + photos), health record.</summary>
[Authorize]
[Route("/logements")]
public sealed class PropertiesController(PropertyQueries queries, AddPropertyHandler addProperty) : Controller
{
    [HttpGet("")]
    public async Task<IActionResult> Index(CancellationToken cancellationToken, int page = 1) =>
        View(this.Paged(SeneCare.Application.Common.Paging.Of(await queries.ListAsync(User.GetUserId()!.Value, cancellationToken), page)));

    [HttpGet("nouveau")]
    public IActionResult Create() =>
        View(new PropertyFormModel { Kind = AppNavigation.IsBusiness(User) ? Domain.Accounts.PropertyKind.Office : Domain.Accounts.PropertyKind.House });

    [HttpPost("nouveau")]
    [RequestSizeLimit(64 * 1024 * 1024)]
    public async Task<IActionResult> Create(PropertyFormModel form, List<IFormFile> photos, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(form);
        var result = await addProperty.HandleAsync(
            new AddPropertyCommand(
                User.GetUserId()!.Value, form.Kind, form.Name, form.NeighborhoodId,
                PropertyFormModel.ParseCoordinate(form.Latitude), PropertyFormModel.ParseCoordinate(form.Longitude),
                form.Landmark, form.Details, [.. photos.Select(p => new UploadedFile(p.OpenReadStream(), p.Length))], form.AddressText),
            cancellationToken);

        if (!result.IsSuccess)
        {
            ModelState.AddModelError(string.Empty, this.ErrorMessage(result.Error));
            return View(form);
        }

        TempData["flash.toast"] = this.Localizer()["Property_Added"].Value;
        return RedirectToAction(nameof(Show), new { id = result.Value });
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Show(Guid id, CancellationToken cancellationToken)
    {
        var book = await queries.HealthBookAsync(User.GetUserId()!.Value, id, cancellationToken);
        return book is null ? NotFound() : View(book);
    }
}

/// <summary>« Signaler » in 3 steps. Works offline: the page is kept on the phone, the form is queued.</summary>
[Authorize]
[Route("/signaler")]
public sealed class ReportController(PropertyQueries properties, CreateRequestHandler create, TimeProvider clock) : Controller
{
    [HttpGet("")]
    [OfflinePage]
    public async Task<IActionResult> Index(Guid? logement, ServiceDomain? domaine, CancellationToken cancellationToken) =>
        View(await BuildAsync(new ReportFormModel { PropertyId = logement, Domain = domaine }, cancellationToken));

    [HttpPost("")]
    [RequestSizeLimit(64 * 1024 * 1024)]
    public async Task<IActionResult> Index(ReportFormModel form, List<IFormFile> photos, IFormFile? voiceNote, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(form);
        var slots = form.Slots
            .Where(s => s > clock.GetUtcNow())
            .Select(s => new TimeSlot(s, s.AddHours(4)))
            .ToList();
        var result = await create.HandleAsync(
            new CreateRequestCommand(
                User.GetUserId()!.Value, form.PropertyId, form.Domain, form.Description, form.Urgency, slots,
                [.. photos.Select(p => new UploadedFile(p.OpenReadStream(), p.Length))],
                voiceNote is { Length: > 0 } ? new UploadedFile(voiceNote.OpenReadStream(), voiceNote.Length) : null,
                form.ClientReference),
            cancellationToken);

        if (!result.IsSuccess)
        {
            ModelState.AddModelError(string.Empty, this.ErrorMessage(result.Error));
            return View(await BuildAsync(form, cancellationToken));
        }

        TempData["flash.toast"] = this.Localizer()["Report_Sent", result.Value.Number].Value;
        return RedirectToAction(nameof(InterventionsController.Show), "Interventions", new { id = result.Value.Id });
    }

    private async Task<ReportPageModel> BuildAsync(ReportFormModel form, CancellationToken cancellationToken)
    {
        var userId = User.GetUserId()!.Value;
        var homes = await properties.ListAsync(userId, cancellationToken);
        var active = homes.Where(h => h.SubscriptionStatus is Domain.Billing.SubscriptionStatus.Active or Domain.Billing.SubscriptionStatus.PastDue).ToList();
        form.PropertyId ??= active.FirstOrDefault()?.Id;
        form.ClientReference ??= Guid.NewGuid().ToString("N");

        string? blocker = homes.Count == 0 ? "Report_NoProperty" : active.Count == 0 ? "Report_NoSubscription" : null;
        return new ReportPageModel
        {
            Properties = active,
            SlotChoices = SlotChoices(clock.GetUtcNow()),
            Form = form,
            Blocker = blocker,
        };
    }

    /// <summary>Next six working days, morning (8 h–12 h) or afternoon (14 h–18 h), Dakar time = UTC.</summary>
    private static List<(DateTimeOffset Start, DateTimeOffset End)> SlotChoices(DateTimeOffset now)
    {
        var choices = new List<(DateTimeOffset, DateTimeOffset)>();
        var day = new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero).AddDays(1);
        while (choices.Count < 8)
        {
            if (day.DayOfWeek != DayOfWeek.Sunday)
            {
                choices.Add((day.AddHours(8), day.AddHours(12)));
                choices.Add((day.AddHours(14), day.AddHours(18)));
            }

            day = day.AddDays(1);
        }

        return choices;
    }
}

/// <summary>Follow-up of requests: timeline, slot choice, contact, validation, dispute.</summary>
[Authorize]
[Route("/interventions")]
public sealed class InterventionsController(
    RequestQueries queries,
    ClientRequestActions actions,
    RequestSimulator simulator,
    IPdfRenderer pdf,
    IWebHostEnvironment environment) : Controller
{
    [HttpGet("")]
    public async Task<IActionResult> Index(CancellationToken cancellationToken, int page = 1) =>
        View(await queries.PageAsync(User.GetUserId()!.Value, page, cancellationToken));

    /// <summary>Intervention report (generated from the technician's notes, checklist and parts).</summary>
    [HttpGet("{id:guid}/rapport.pdf")]
    public async Task<IActionResult> Report(Guid id, CancellationToken cancellationToken)
    {
        var detail = await queries.DetailAsync(User.GetUserId()!.Value, id, cancellationToken);
        if (detail?.Report is null)
        {
            return NotFound();
        }

        return File(pdf.FieldReport(InterventionDocuments.Report(detail, this.Localizer())), "application/pdf", $"rapport-{detail.Summary.Number}.pdf");
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Show(Guid id, CancellationToken cancellationToken)
    {
        var detail = await queries.DetailAsync(User.GetUserId()!.Value, id, cancellationToken);
        if (detail is null)
        {
            return NotFound();
        }

        return View(new RequestPageModel
        {
            Detail = detail,
            Timeline = RequestTimeline.Build(detail.Summary.Status, detail.History, detail.Summary.AppointmentAt, this.Localizer()),
            CanSimulate = environment.IsDevelopment(),
        });
    }

    [HttpPost("{id:guid}/creneau")]
    public async Task<IActionResult> ChooseSlot(Guid id, DateTimeOffset slot, CancellationToken cancellationToken) =>
        Done(id, await actions.ChooseSlotAsync(User.GetUserId()!.Value, id, slot, cancellationToken), "Request_SlotChosen");

    [HttpPost("{id:guid}/valider")]
    public async Task<IActionResult> Validate(Guid id, int score, string? comment, bool publish, CancellationToken cancellationToken) =>
        Done(id, await actions.ValidateAsync(User.GetUserId()!.Value, id, score, comment, publish, cancellationToken), "Request_Validated");

    [HttpPost("{id:guid}/contester")]
    public async Task<IActionResult> Dispute(Guid id, string? reason, CancellationToken cancellationToken) =>
        Done(id, await actions.DisputeAsync(User.GetUserId()!.Value, id, reason, cancellationToken), "Request_Disputed");

    [HttpPost("{id:guid}/annuler")]
    public async Task<IActionResult> Cancel(Guid id, string? reason, CancellationToken cancellationToken) =>
        Done(id, await actions.CancelAsync(User.GetUserId()!.Value, id, reason, cancellationToken), "Request_Cancelled");

    /// <summary>Development only: plays the dispatcher / technician side (Phases 8–9 build the real tools).</summary>
    [HttpPost("{id:guid}/simulation/{step}")]
    public async Task<IActionResult> Simulate(Guid id, SimulationStep step, CancellationToken cancellationToken)
    {
        if (!environment.IsDevelopment() || await queries.DetailAsync(User.GetUserId()!.Value, id, cancellationToken) is null)
        {
            return NotFound();
        }

        return Done(id, await simulator.RunAsync(id, step, cancellationToken), "Simulation_Done");
    }

    private RedirectToActionResult Done(Guid id, Application.Common.Result<Guid> result, string successKey)
    {
        TempData["flash.toast"] = result.IsSuccess ? this.Localizer()[successKey].Value : this.ErrorMessage(result.Error);
        return RedirectToAction(nameof(Show), new { id });
    }
}

/// <summary>« Mon abonnement »: status, due dates, invoices. Businesses: the manager only.</summary>
[Authorize(Policy = Policies.Billing)]
[Route("/abonnement")]
public sealed class SubscriptionController(
    SubscriptionQueries queries,
    PrepareInvoiceHandler prepareInvoice,
    DeclarePaymentHandler declarePayment,
    ChangeOfferHandler changeOffer) : Controller
{
    [HttpGet("")]
    public async Task<IActionResult> Index(CancellationToken cancellationToken)
    {
        var userId = User.GetUserId()!.Value;
        var dues = new Dictionary<Guid, InvoiceDue>();
        var subscriptions = await queries.ListAsync(userId, cancellationToken);
        foreach (var subscription in subscriptions)
        {
            if (await prepareInvoice.HandleAsync(userId, subscription.Id, cancellationToken) is { } due)
            {
                dues[subscription.Id] = due;
            }
        }

        // Read again only when preparing has just issued an invoice (it must appear in the list): usually not.
        var known = subscriptions.SelectMany(s => s.Invoices).Select(i => i.Id).ToHashSet();
        if (dues.Values.Any(d => !known.Contains(d.InvoiceId)))
        {
            subscriptions = await queries.ListAsync(userId, cancellationToken);
        }

        // Invoices 50 at a time (« page » in the address), newest first.
        var invoicePage = SeneCare.Application.Common.Paging.Clamp(int.TryParse(Request.Query["page"], out var p) ? p : 1);
        if (subscriptions.Any(s => s.Invoices.Count > invoicePage * SeneCare.Application.Common.Paging.Size) || invoicePage > 1)
        {
            this.Paged(SeneCare.Application.Common.Paging.Of(subscriptions.SelectMany(s => s.Invoices).ToList(), invoicePage));
        }

        subscriptions = [.. subscriptions.Select(s => s with { Invoices = SeneCare.Application.Common.Paging.Of(s.Invoices, invoicePage).Items })];
        var items = new List<SubscriptionPageItem>();
        foreach (var s in subscriptions)
        {
            // « Changer de formule »: household owner / company manager, once the subscription has started.
            var offer = await changeOffer.OptionsAsync(userId, s.Id, cancellationToken);
            items.Add(dues.TryGetValue(s.Id, out var due)
                ? new SubscriptionPageItem(s, due, due.WaveUrl is { } url ? QrCode.Svg(url) : null, offer)
                : new SubscriptionPageItem(s, null, null, offer));
        }

        if (items.Count == 0 && AppNavigation.IsBusinessManager(User))
        {
            return Redirect("/entreprise/offre");
        }

        return View(items);
    }

    /// <summary>Another offer (or monthly ↔ annual) from the next period on; the current one again withdraws the change.</summary>
    [HttpPost("{id:guid}/formule")]
    public async Task<IActionResult> ChangeOffer(Guid id, string? plan, bool annual, CancellationToken cancellationToken)
    {
        var result = await changeOffer.ScheduleAsync(User.GetUserId()!.Value, id, plan, annual, cancellationToken);
        TempData["flash.toast"] = result.IsSuccess ? this.Localizer()["Offer_Change_Saved"].Value : this.ErrorMessage(result.Error);
        return Redirect("/abonnement#formule-" + id.ToString("N", System.Globalization.CultureInfo.InvariantCulture));
    }

    [HttpPost("{id:guid}/formule/annuler")]
    public async Task<IActionResult> CancelOfferChange(Guid id, CancellationToken cancellationToken)
    {
        var result = await changeOffer.CancelAsync(User.GetUserId()!.Value, id, cancellationToken);
        TempData["flash.toast"] = result.IsSuccess ? this.Localizer()["Offer_Change_Withdrawn"].Value : this.ErrorMessage(result.Error);
        return Redirect("/abonnement");
    }

    /// <summary>« J'ai payé » after paying with Wave or Orange Money: a Finance admin checks and activates.</summary>
    [HttpPost("factures/{invoiceId:guid}/paiement")]
    public async Task<IActionResult> DeclarePayment(Guid invoiceId, string? reference, SeneCare.Domain.Billing.PaymentChannel channel = SeneCare.Domain.Billing.PaymentChannel.Wave, CancellationToken cancellationToken = default)
    {
        var result = await declarePayment.HandleAsync(User.GetUserId()!.Value, invoiceId, reference, channel, cancellationToken);
        TempData["flash.toast"] = result.IsSuccess ? this.Localizer()["Payment_Declared"].Value : this.ErrorMessage(result.Error);
        return RedirectToAction(nameof(Index));
    }

    /// <summary>Invoice, or receipt once paid, as a PDF (members of the account only).</summary>
    [HttpGet("factures/{invoiceId:guid}.pdf")]
    public async Task<IActionResult> InvoicePdf(Guid invoiceId, [FromServices] InvoiceDocumentQuery documents, [FromServices] IPdfRenderer pdf, CancellationToken cancellationToken)
    {
        if (await documents.HandleAsync(User.GetUserId()!.Value, invoiceId, cancellationToken) is not { } found)
        {
            return NotFound();
        }

        var paid = found.Invoice.Status == SeneCare.Domain.Billing.InvoiceStatus.Paid;
        return File(pdf.Invoice(InvoiceDocuments.Build(found, this.Localizer())), "application/pdf", $"{(paid ? "recu" : "facture")}-{found.Invoice.Number}.pdf");
    }
}

/// <summary>Photos, voice notes and documents, only for people allowed to see them.</summary>
[Authorize]
public sealed class MediaController(MediaAccess media, IAuthorizationService authorization) : Controller
{
    [HttpGet("/fichiers/{id:guid}")]
    public async Task<IActionResult> Show(Guid id, CancellationToken cancellationToken)
    {
        // Technicians are not « back-office »: they only see the files of the customers they work for.
        var isBackOffice = (await authorization.AuthorizeAsync(User, Policies.BackOffice)).Succeeded;
        var content = await media.OpenAsync(User.GetUserId()!.Value, isBackOffice, id, cancellationToken);
        if (content is null)
        {
            return NotFound();
        }

        // Private: may be kept by this browser, never by shared caches.
        Response.Headers.CacheControl = "private, max-age=86400";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(content.Content, content.ContentType);
    }
}

internal static class ControllerLocalizerExtensions
{
    public static IStringLocalizer<SharedResource> Localizer(this Controller controller) =>
        controller.HttpContext.RequestServices.GetRequiredService<IStringLocalizer<SharedResource>>();
}
