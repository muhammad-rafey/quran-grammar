import CoreText
import UIKit

/// React Native draws text with TextKit, which misplaces letters that a Nastaliq font builds from
/// several glyphs. When a letter has two or more parts beside itself, their places are swapped: the
/// dots of «پ» in «پہلے» come under its «ہ», and the dots of «ة» in «جَنَّة» come below it. TextKit
/// also hides the «لا» of «لأ». CoreText places all of them as the font intends, so its places are
/// copied just before such a text is drawn. Where both agree, nothing changes.
extension NSLayoutManager {
  /// PostScript names of the fonts that need it. Every other text is drawn as it always was.
  private static let fontNames: Set<String> = ["JameelNooriNastaleeq", "NotoNastaliqUrdu-Regular"]

  /// Call once, when the app starts.
  static func placeLetterPartsWhenDrawing() {
    guard
      let drawing = class_getInstanceMethod(self, #selector(drawGlyphs(forGlyphRange:at:))),
      let corrected = class_getInstanceMethod(self, #selector(drawPlacedGlyphs(forGlyphRange:at:)))
    else { return }
    method_exchangeImplementations(drawing, corrected)
  }

  @objc private func drawPlacedGlyphs(forGlyphRange glyphs: NSRange, at origin: CGPoint) {
    if glyphs.length > 0, let text = textStorage, Self.hasLetterParts(text) {
      enumerateLineFragments(forGlyphRange: glyphs) { _, _, _, line, _ in
        self.placeLetterParts(in: line, of: text)
      }
    }
    // The two methods are exchanged: this is TextKit's own drawing.
    drawPlacedGlyphs(forGlyphRange: glyphs, at: origin)
  }

  private static func hasLetterParts(_ text: NSTextStorage) -> Bool {
    var found = false
    text.enumerateAttribute(.font, in: NSRange(location: 0, length: text.length)) { font, _, stop in
      guard let font = font as? UIFont, fontNames.contains(font.fontName) else { return }
      found = true
      stop.pointee = true
    }
    return found
  }

  private func placeLetterParts(in line: NSRange, of text: NSTextStorage) {
    var ids = [CGGlyph](repeating: 0, count: line.length)
    var characters = [Int](repeating: 0, count: line.length)
    getGlyphs(
      in: line, glyphs: &ids, properties: nil, characterIndexes: &characters, bidiLevels: nil)

    // The letters drawn with three or more glyphs: the character of each and its glyphs in the line.
    var letters: [(character: Int, glyphs: Range<Int>)] = []
    var start = 0
    for end in 1...line.length where end == line.length || characters[end] != characters[start] {
      if end - start > 2 { letters.append((characters[start], start..<end)) }
      start = end
    }
    guard !letters.isEmpty else { return }

    let intended = intendedGlyphs(
      of: Set(letters.flatMap { [$0.character - 1, $0.character] }),
      in: characterRange(forGlyphRange: line, actualGlyphRange: nil), of: text)
    for letter in letters {
      guard let parts = intended[letter.character], let itself = parts.last else { continue }
      let first = letter.glyphs.lowerBound
      if ids[first] == itself.id {
        // TextKit puts the letter itself first, and puts that one glyph in the right place.
        let place = location(forGlyphAt: line.location + first)
        var rest = Array(letter.glyphs.dropFirst())
        for part in parts.dropLast() {
          guard let next = rest.firstIndex(where: { ids[$0] == part.id }) else { continue }
          setLocation(
            CGPoint(
              x: place.x + part.place.x - itself.place.x, y: place.y - part.place.y + itself.place.y),
            forStartOfGlyphRange: NSRange(location: line.location + rest.remove(at: next), length: 1))
        }
      } else if first > 0, let joined = intended[letter.character - 1]?.last,
        ids[first - 1] == joined.id, notShownAttribute(forGlyphAt: line.location + first - 1)
      {
        // «لأ»: the glyph shared with the letter before was taken for an empty one.
        setNotShownAttribute(false, forGlyphAt: line.location + first - 1)
      }
    }
  }

  private typealias PlacedGlyph = (id: CGGlyph, place: CGPoint)

  /// CoreText's glyphs of some characters. In a run from right to left each letter follows its parts.
  private func intendedGlyphs(
    of characters: Set<Int>, in range: NSRange, of text: NSTextStorage
  ) -> [Int: [PlacedGlyph]] {
    var glyphs: [Int: [PlacedGlyph]] = [:]
    let line = CTLineCreateWithAttributedString(text.attributedSubstring(from: range))
    for run in CTLineGetGlyphRuns(line) as? [CTRun] ?? [] {
      let attributes = CTRunGetAttributes(run) as NSDictionary
      guard
        CTRunGetStatus(run).contains(.rightToLeft),
        let font = attributes[kCTFontAttributeName] as? UIFont,
        Self.fontNames.contains(font.fontName)
      else { continue }
      let count = CTRunGetGlyphCount(run)
      var ids = [CGGlyph](repeating: 0, count: count)
      var places = [CGPoint](repeating: .zero, count: count)
      var indices = [CFIndex](repeating: 0, count: count)
      CTRunGetGlyphs(run, CFRange(), &ids)
      CTRunGetPositions(run, CFRange(), &places)
      CTRunGetStringIndices(run, CFRange(), &indices)
      for glyph in 0..<count where characters.contains(range.location + indices[glyph]) {
        glyphs[range.location + indices[glyph], default: []].append((ids[glyph], places[glyph]))
      }
    }
    return glyphs
  }
}
