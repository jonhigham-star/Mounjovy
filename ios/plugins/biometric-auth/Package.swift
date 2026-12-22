// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "CapacitorBiometricAuth",
    platforms: [.iOS(.v14)],
    products: [
        .library(name: "CapacitorBiometricAuth", targets: ["BiometricAuthPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "7.0.0")
    ],
    targets: [
        .target(
            name: "BiometricAuthPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm")
            ],
            path: "Sources/BiometricAuthPlugin")
    ]
)
