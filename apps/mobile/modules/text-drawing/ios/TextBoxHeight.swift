import UIKit

/// React Native measures a text and later lays it out again, to draw it, in a box of that height. Far
/// down a page the rounding of positions can leave the box a hair too short: 1121.9998 points for
/// lines that need 1122. TextKit then leaves out the last line, and in a Nastaliq font it never
/// finishes and the app freezes. Half a point more makes room for the line; nothing else changes.
extension NSLayoutManager {
  /// Call once, when the app starts.
  static func allowForRoundedBoxes() {
    guard
      let adding = class_getInstanceMethod(self, #selector(addTextContainer(_:))),
      let roomy = class_getInstanceMethod(self, #selector(addRoomyTextContainer(_:)))
    else { return }
    method_exchangeImplementations(adding, roomy)
  }

  @objc private func addRoomyTextContainer(_ box: NSTextContainer) {
    // Only the boxes React Native draws in: it measures in one without an end, and a height of 0
    // means the same to TextKit.
    let height = box.size.height
    if !usesFontLeading, box.lineFragmentPadding == 0, height > 0, height < 1_000_000 {
      box.size.height = height + 0.5
    }
    // The two methods are exchanged: this is TextKit's own.
    addRoomyTextContainer(box)
  }
}
