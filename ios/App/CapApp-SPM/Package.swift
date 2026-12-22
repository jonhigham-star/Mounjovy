// swift-tools-version: 5.9
import PackageDescription

// The plugins are copied into ios/plugins so Xcode builds from this repository alone.
// Use "npx cap copy ios" to refresh the app. "npx cap sync" would rewrite this file.
let package = Package(
    name: "CapApp-SPM",
    platforms: [.iOS(.v14)],
    products: [
        .library(
            name: "CapApp-SPM",
            targets: ["CapApp-SPM"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "7.0.0"),
        .package(name: "CapacitorLocalNotifications", path: "../../plugins/local-notifications"),
        .package(name: "CapacitorBiometricAuth", path: "../../plugins/biometric-auth"),
        .package(name: "CapacitorPushNotifications", path: "../../plugins/push-notifications")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "CapacitorLocalNotifications", package: "CapacitorLocalNotifications"),
                .product(name: "CapacitorBiometricAuth", package: "CapacitorBiometricAuth"),
                .product(name: "CapacitorPushNotifications", package: "CapacitorPushNotifications")
            ]
        )
    ]
)
