import BloomCore
import StoreKit
import SwiftUI

/// Bloom Pro, a subscription through the App Store (StoreKit 2): CA$4.99 a month or CA$34.99 a year
/// (dossier/bloom-pro-pricing.md). Free gives 14 AI step suggestions a month, then Bloom's own rules, and one team
/// garden of up to six people; Pro makes both unlimited. Everything the core loop needs stays free.
///
/// The product has to exist before it can be bought: in App Store Connect for TestFlight and the App Store, or in
/// Bloom.storekit for testing from Xcode (Edit Scheme → Run → Options → StoreKit Configuration). Until then
/// the upgrade screen says so instead of pretending to sell anything.
@Observable
@MainActor
final class ProStore {
    static let shared = ProStore()
    enum Plan: String, CaseIterable { case yearly, monthly }
    static func productID(_ plan: Plan) -> String { "ca.inf2573.bloom.pro.\(plan.rawValue)" }
    static let productIDs = Plan.allCases.map(productID)
    /// Shown before the App Store answers (or in a build without the products), so the price is never hidden
    static let listPrice: [Plan: String] = [.yearly: "CA$34.99", .monthly: "CA$4.99"]

    private(set) var isPro = false
    /// What the App Store says this Apple ID owns
    private var ownsPro = false

    #if DEBUG
    /// Developer tools → "Turn on Pro for demo": Pro on this phone only, for live demos. Nothing is bought or
    /// synced, and release builds don't have it.
    var demoPro: Bool = UserDefaults.standard.bool(forKey: "bloom.demoPro") {
        didSet {
            UserDefaults.standard.set(demoPro, forKey: "bloom.demoPro")
            isPro = ownsPro || demoPro
        }
    }
    #else
    let demoPro = false
    #endif
    private(set) var products: [Plan: Product] = [:]
    private(set) var loaded = false
    @ObservationIgnored private var updates: Task<Void, Never>?

    /// Loads the product and what this Apple ID already owns, then keeps listening for renewals and refunds
    func start() async {
        if updates == nil {
            updates = Task { [weak self] in
                for await update in Transaction.updates {
                    if case .verified(let transaction) = update { await transaction.finish() }
                    await self?.refresh()
                }
            }
        }
        await loadProducts()
        loaded = true
        await refresh()
    }

    func refresh() async {
        var owned = false
        for await entitlement in Transaction.currentEntitlements {
            if case .verified(let transaction) = entitlement, Self.productIDs.contains(transaction.productID),
               transaction.revocationDate == nil {
                owned = true
            }
        }
        ownsPro = owned
        isPro = owned || demoPro
    }

    enum Outcome { case upgraded, cancelled, pending, unavailable, failed }

    private func loadProducts() async {
        let found = (try? await Product.products(for: Self.productIDs)) ?? []
        for plan in Plan.allCases {
            if let product = found.first(where: { $0.id == Self.productID(plan) }) { products[plan] = product }
        }
    }

    /// The price to show for a plan: the App Store's own, or the list price until it answers
    func price(_ plan: Plan) -> String { products[plan]?.displayPrice ?? Self.listPrice[plan] ?? "" }

    func purchase(_ plan: Plan) async -> Outcome {
        if products[plan] == nil { await loadProducts() }
        guard let product = products[plan] else { return .unavailable }
        do {
            switch try await product.purchase() {
            case .success(let result):
                guard case .verified(let transaction) = result else { return .failed }
                await transaction.finish()
                await refresh()
                return .upgraded
            case .userCancelled: return .cancelled
            case .pending: return .pending
            @unknown default: return .failed
            }
        } catch {
            return .failed
        }
    }

    func restore() async {
        try? await AppStore.sync()
        await refresh()
    }
}

/// "Get Bloom Pro": what Free and Pro include, side by side, and one button
struct ProPaywall: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(ProStore.self) private var pro
    @State private var working = false
    @State private var note: String?
    @State private var plan: ProStore.Plan = .yearly
    @State private var managing = false
    /// The Free and Pro columns widen with the text size, so "Unlimited" never breaks or clips
    @ScaledMetric(relativeTo: .subheadline) private var freeWidth: CGFloat = 64
    @ScaledMetric(relativeTo: .subheadline) private var proWidth: CGFloat = 72

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.body.weight(.semibold)).frame(width: 40, height: 40)
                }
                .buttonStyle(.bordered)
                .buttonBorderShape(.circle)
                .tint(Color.ink2)
                .accessibilityLabel("Close")
            }
            .padding(.top, 12)

            ScrollView {
                VStack(spacing: 22) {
                    Image(systemName: "sparkles")
                        .font(.title.weight(.semibold))
                        .foregroundStyle(Color.onCobalt)
                        .frame(width: 64, height: 64)
                        .background(Color.cobalt, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .riso(radius: 18)
                        .padding(.top, 8)
                    VStack(spacing: 8) {
                        Text("Get Bloom Pro")
                            .font(BloomFont.hand(40))
                            .foregroundStyle(Color.ink)
                        Text("More AI help, and gardens with all your friends.")
                            .foregroundStyle(Color.ink2)
                            .multilineTextAlignment(.center)
                    }
                    comparison
                    plans
                }
                .padding(.bottom, 20)
            }
            .scrollIndicators(.hidden)

            VStack(spacing: 10) {
                if let note {
                    Text(note).font(.footnote).foregroundStyle(Color.due).multilineTextAlignment(.center)
                }
                Button {
                    Task { await upgrade() }
                } label: {
                    Group {
                        if working { ProgressView() } else {
                            // The price is always on the button, never only after the tap
                            Text(plan == .yearly ? "Get Pro for \(pro.price(.yearly)) a year" : "Get Pro for \(pro.price(.monthly)) a month")
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(working || pro.isPro)
                Text(plan == .yearly ? "Renews yearly until you cancel." : "Renews monthly until you cancel.")
                    .font(.footnote).foregroundStyle(Color.muted).multilineTextAlignment(.center)
                HStack(spacing: 18) {
                    // Cancelling is one tap away, in Apple's own subscription settings
                    Button("Cancel anytime") { managing = true }
                    Button("Restore purchases") { Task { working = true; await pro.restore(); working = false } }
                }
                .font(.footnote)
            }
            .padding(.bottom, 12)
        }
        .padding(.horizontal, Layout.margin)
        .background(Color.paper)
        .onChange(of: pro.isPro) { _, isPro in if isPro { dismiss() } }
        .manageSubscriptionsSheet(isPresented: $managing)
    }

    private var comparison: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Features").foregroundStyle(Color.ink2)
                Spacer()
                Text("Free").foregroundStyle(Color.ink2).frame(width: freeWidth)
                Text("Pro").fontWeight(.semibold).foregroundStyle(Color.cobalt).frame(width: proWidth)
            }
            .font(.subheadline)
            .padding(.vertical, 12)
            // Only what Pro adds; everything else is the same on both, so it isn't listed
            row("AI step suggestions", free: .text("14/mo"), pro: .text("Unlimited"))
            row("Team gardens", free: .text("1"), pro: .text("Unlimited"))
            row("People per garden", free: .text("Up to \(freeTeamSize)"), pro: .text("Unlimited"))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 6)
        .card()
    }

    /// Yearly or monthly, both prices in plain sight
    private var plans: some View {
        VStack(spacing: 10) {
            planOption(.yearly, title: "Yearly", price: "\(pro.price(.yearly)) a year",
                       detail: "Save \(yearlySaving)%")
            planOption(.monthly, title: "Monthly", price: "\(pro.price(.monthly)) a month", detail: nil)
        }
    }

    /// How much less a year of the yearly plan costs than twelve months of the monthly one, rounded down so it's
    /// never more than the real saving; from the App Store's prices when it has them
    private var yearlySaving: Int {
        var yearly = Decimal(string: "34.99")!, monthly = Decimal(string: "4.99")!
        if let y = pro.products[.yearly], let m = pro.products[.monthly] { yearly = y.price; monthly = m.price }
        let full = monthly * 12
        guard full > 0 else { return 0 }
        return Int(floor(NSDecimalNumber(decimal: (1 - yearly / full) * 100).doubleValue))
    }

    private func planOption(_ option: ProStore.Plan, title: String, price: String, detail: String?) -> some View {
        let on = plan == option
        return Button { withAnimation(.snappy) { plan = option } } label: {
            HStack(spacing: 12) {
                Image(systemName: on ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(on ? Color.cobalt : Color.muted)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.headline).foregroundStyle(Color.ink)
                    if let detail { Text(detail).font(.subheadline).foregroundStyle(Color.ink2) }
                }
                Spacer(minLength: 8)
                Text(price).font(.subheadline.weight(.semibold)).foregroundStyle(on ? Color.cobalt : Color.ink)
            }
            .padding(16)
            .background(Color.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(on ? Color.cobalt : Color.line, lineWidth: on ? 2 : 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityLabel("\(title), \(price)\(detail.map { ", " + $0 } ?? "")")
    }

    private enum Cell { case yes, text(String) }

    private func row(_ feature: String, free: Cell, pro: Cell) -> some View {
        HStack {
            Text(feature).foregroundStyle(Color.ink).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            cell(free, highlight: false).frame(width: freeWidth)
            cell(pro, highlight: true).frame(width: proWidth)
        }
        .padding(.vertical, 14)
        .overlay(alignment: .top) { Rectangle().fill(Color.line).frame(height: 0.5) }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func cell(_ value: Cell, highlight: Bool) -> some View {
        switch value {
        case .yes:
            Image(systemName: "checkmark").fontWeight(.semibold)
                .foregroundStyle(highlight ? Color.cobalt : Color.ink2)
                .accessibilityLabel("Included")
        case .text(let text):
            Text(text).font(.subheadline.weight(highlight ? .semibold : .regular))
                .foregroundStyle(highlight ? Color.cobalt : Color.ink2)
                .multilineTextAlignment(.center)
        }
    }

    private func upgrade() async {
        working = true
        note = nil
        switch await pro.purchase(plan) {
        case .upgraded: break
        case .cancelled: break
        case .pending: note = "Your purchase is waiting for approval."
        case .unavailable: note = "Bloom Pro isn't on sale in this build yet."
        case .failed: note = "That didn't go through. Nothing was charged; try again."
        }
        working = false
    }
}
