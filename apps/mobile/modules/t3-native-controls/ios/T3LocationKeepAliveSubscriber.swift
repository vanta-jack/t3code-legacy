import CoreLocation
import ExpoModulesCore
import UIKit

/// Builds that set `T3LocationKeepAlive` in Info.plist keep coarse location updates running while
/// the app is in the background, so iOS does not suspend it and server connections stay open.
public final class T3LocationKeepAliveSubscriber: ExpoAppDelegateSubscriber, CLLocationManagerDelegate {
  private lazy var manager: CLLocationManager = {
    let manager = CLLocationManager()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyThreeKilometers
    manager.distanceFilter = CLLocationDistanceMax
    manager.pausesLocationUpdatesAutomatically = false
    manager.allowsBackgroundLocationUpdates = true
    return manager
  }()

  private let enabled = Bundle.main.object(forInfoDictionaryKey: "T3LocationKeepAlive") as? Bool == true

  public func applicationDidBecomeActive(_ application: UIApplication) {
    guard enabled else { return }
    manager.stopUpdatingLocation()
    if manager.authorizationStatus == .notDetermined {
      manager.requestWhenInUseAuthorization()
    }
  }

  // With "While Using" permission, updates continue in the background only when they start
  // while the app is still in the foreground.
  public func applicationWillResignActive(_ application: UIApplication) {
    guard enabled else { return }
    switch manager.authorizationStatus {
    case .authorizedWhenInUse, .authorizedAlways: manager.startUpdatingLocation()
    default: break
    }
  }

  public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {}

  public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
