// What SwiftUI lacks on macOS 12 and 13, under the names the pages already use: these stand in front of SwiftUI's own and
// hand over to it where it has them.
import SwiftUI

extension View {
    @ViewBuilder func onChange<V: Equatable>(of v: V, _ act: @escaping (V, V) -> Void) -> some View {
        if #available(macOS 14, *) { onChange(of: v, initial: false, act) } else { onChange(of: v) { [v] new in act(v, new) } }
    }
}

extension Scene {
    func defaultSize(width: CGFloat, height: CGFloat) -> some Scene {
        if #available(macOS 13, *) { return defaultSize(CGSize(width: width, height: height)) } else { return self }
    }
}
