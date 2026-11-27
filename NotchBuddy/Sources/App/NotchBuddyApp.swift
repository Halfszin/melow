import SwiftUI
import AppKit

@main
struct NotchBuddyApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) var delegate

    init() {
        // Fork: Portuguese (Brazil) unless another language is picked in Settings (registered defaults lose to a saved choice).
        UserDefaults.standard.register(defaults: ["AppleLanguages": ["pt-BR"]])
    }

    var body: some Scene {
        Settings {
            SettingsView()
        }
        #if !APPSTORE
        .commands {
            // ⌘, and Coucou → Settings… open the notch's pages of the Coucou window.
            CommandGroup(replacing: .appSettings) {
                Button(NSLocalizedString("Settings…", comment: "")) {
                    delegate.openSettings()
                }
                .keyboardShortcut(",")
            }
        }
        #endif
    }
}
