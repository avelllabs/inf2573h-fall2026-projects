import ExpoModulesCore
import MapKit

// Grocery stores near a point, from Apple Maps. Fast, no API key, and nothing leaves Apple's own services.
public final class StoreSearchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StoreSearch")

    AsyncFunction("search") { (latitude: Double, longitude: Double, radius: Double) async throws -> [[String: Any]] in
      let center = CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
      let region = MKCoordinateRegion(center: center, latitudinalMeters: radius * 2, longitudinalMeters: radius * 2)

      // Plain searches find the supermarkets people mean; Apple's "food market" category alone also returns
      // specialty shops. Keep only results Apple files as food markets.
      var items: [MKMapItem] = []
      for query in ["supermarket", "grocery store"] {
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = query
        request.region = region
        request.resultTypes = .pointOfInterest
        request.pointOfInterestFilter = MKPointOfInterestFilter(including: [.foodMarket])
        if let response = try? await MKLocalSearch(request: request).start() { items.append(contentsOf: response.mapItems) }
      }

      var seen = Set<String>()
      return items.compactMap { item in
        guard let name = item.name else { return nil }
        let c = item.placemark.coordinate
        let id = "apple:\(name)@\(String(format: "%.4f,%.4f", c.latitude, c.longitude))"
        guard seen.insert(id).inserted else { return nil }
        let p = item.placemark
        let street = [p.subThoroughfare, p.thoroughfare].compactMap { $0 }.joined(separator: " ")
        let address = [street, p.locality ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")
        return ["id": id, "name": name, "address": address, "latitude": c.latitude, "longitude": c.longitude]
      }
    }
  }
}
