import BloomCore
import SwiftUI
import UIKit

// Notes in the style of Apple Notes: a plain page with the date at the top, the first line as a bold title and
// the rest as body text, no box around it; on the shelf, a white card with the title in bold and the next lines
// in grey. The text is still one plain string (the material's note), so the web and older builds read it as before.

/// The Notes amber, for the caret and the little Notes marks (never for text, which stays ink for contrast)
extension Color {
    static let notesAmber = Color(UIColor.bloom(0xC9940A, 0xF2C230))
}

/// Splits a note into what Notes shows: the first non-empty line as the title, and the rest
func notePreview(_ text: String) -> (title: String, body: String) {
    let lines = text.components(separatedBy: .newlines)
    guard let i = lines.firstIndex(where: { !$0.trimmingCharacters(in: .whitespaces).isEmpty }) else { return ("New note", "") }
    let rest = lines[(i + 1)...].map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }.joined(separator: " ")
    return (lines[i].trimmingCharacters(in: .whitespaces), rest)
}

/// A note's tile on the shelf, like a note in Notes' gallery view
struct NoteTile: View {
    let material: Material

    var body: some View {
        let parts = notePreview(material.note ?? "")
        VStack(alignment: .leading, spacing: 4) {
            Text(parts.title)
                .font(.subheadline.weight(.bold))
                .foregroundStyle(Color.ink)
                .lineLimit(2)
            if !parts.body.isEmpty {
                Text(parts.body)
                    .font(.caption)
                    .foregroundStyle(Color.ink2)
                    .lineLimit(4)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(12)
        .background(Color.card)
        .overlay(alignment: .top) { Rectangle().fill(Color.notesAmber).frame(height: 4) }
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Color.line, lineWidth: 1))
    }
}

/// The page a note is written on: the date centred at the top, then the text, first line bold like a title
struct NotePage: View {
    @Binding var text: String
    let date: Date
    var placeholder = "Title"
    var focused: FocusState<Bool>.Binding

    var body: some View {
        VStack(spacing: 10) {
            Text(date.formatted(.dateTime.day().month(.wide).year().hour().minute()))
                .font(.footnote)
                .foregroundStyle(Color.muted)
                .frame(maxWidth: .infinity)
            ZStack(alignment: .topLeading) {
                if text.isEmpty {
                    Text(placeholder)
                        .font(.title2.weight(.bold))
                        .foregroundStyle(Color.muted)
                        .padding(.top, 8)
                        .padding(.leading, 5)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
                NotesTextView(text: $text, focused: focused)
                    .frame(minHeight: 320)
                    .accessibilityLabel("Note")
            }
        }
    }
}

/// A text view that styles the first line as the title and the rest as body text, as Notes does, and follows
/// the person's text size
struct NotesTextView: UIViewRepresentable {
    @Binding var text: String
    var focused: FocusState<Bool>.Binding

    func makeUIView(context: Context) -> UITextView {
        let view = UITextView()
        view.backgroundColor = .clear
        view.isScrollEnabled = false
        view.adjustsFontForContentSizeCategory = true
        view.tintColor = UIColor(Color.notesAmber)
        view.textContainerInset = UIEdgeInsets(top: 8, left: 0, bottom: 8, right: 0)
        view.delegate = context.coordinator
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        context.coordinator.apply(text, to: view)
        return view
    }

    func updateUIView(_ view: UITextView, context: Context) {
        context.coordinator.parent = self
        if view.text != text { context.coordinator.apply(text, to: view) }
        if focused.wrappedValue, !view.isFirstResponder {
            DispatchQueue.main.async { view.becomeFirstResponder() }
        }
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextView, context: Context) -> CGSize? {
        let width = proposal.width ?? UIScreen.main.bounds.width
        let size = uiView.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude))
        return CGSize(width: width, height: size.height)
    }

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UITextViewDelegate {
        var parent: NotesTextView
        init(_ parent: NotesTextView) { self.parent = parent }

        static var titleFont: UIFont {
            let base = UIFont.preferredFont(forTextStyle: .title2)
            return UIFont(descriptor: base.fontDescriptor.withSymbolicTraits(.traitBold) ?? base.fontDescriptor, size: 0)
        }
        static var bodyFont: UIFont { .preferredFont(forTextStyle: .body) }

        /// The first line in the title font, everything after it in body text, both in ink
        func styled(_ text: String) -> NSAttributedString {
            let out = NSMutableAttributedString(string: text, attributes: [
                .font: Self.bodyFont, .foregroundColor: UIColor(Color.ink),
            ])
            let ns = text as NSString
            let firstLine = ns.lineRange(for: NSRange(location: 0, length: 0))
            out.addAttribute(.font, value: Self.titleFont, range: firstLine)
            return out
        }

        func apply(_ text: String, to view: UITextView) {
            let selection = view.selectedRange
            view.attributedText = styled(text)
            view.typingAttributes = typing(in: view, at: selection.location)
            if selection.location <= (text as NSString).length { view.selectedRange = selection }
        }

        private func typing(in view: UITextView, at location: Int) -> [NSAttributedString.Key: Any] {
            let firstLineEnd = (view.text as NSString).lineRange(for: NSRange(location: 0, length: 0)).upperBound
            let onTitle = location <= firstLineEnd && !(view.text as NSString).substring(to: min(location, firstLineEnd)).contains("\n")
            return [.font: onTitle ? Self.titleFont : Self.bodyFont, .foregroundColor: UIColor(Color.ink)]
        }

        func textViewDidChange(_ view: UITextView) {
            parent.text = view.text
            // Don't restyle mid-composition (pinyin, kana…), or the candidate text is lost
            guard view.markedTextRange == nil else { return }
            // Restyle so a new first line becomes the title, keeping the caret where it was
            apply(view.text, to: view)
        }

        func textViewDidChangeSelection(_ view: UITextView) {
            view.typingAttributes = typing(in: view, at: view.selectedRange.location)
        }

        func textViewDidBeginEditing(_ textView: UITextView) {
            DispatchQueue.main.async { self.parent.focused.wrappedValue = true }
        }

        func textViewDidEndEditing(_ textView: UITextView) {
            DispatchQueue.main.async { self.parent.focused.wrappedValue = false }
        }
    }
}
