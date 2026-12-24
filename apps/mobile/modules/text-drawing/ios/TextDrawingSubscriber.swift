import ExpoModulesCore

public class TextDrawingSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    NSLayoutManager.allowForRoundedBoxes()
    NSLayoutManager.placeLetterPartsWhenDrawing()
    return true
  }
}
