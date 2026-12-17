plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

// Distribution values are supplied by the coordinated phone/watch release.
// Builds without these values keep their development version; debug signing
// never inherits release keys.
val releaseVersionCode = providers.gradleProperty("formeWatchVersionCode").orNull
val releaseVersionName = providers.gradleProperty("formeWatchVersionName").orNull
val parsedReleaseVersionCode = releaseVersionCode?.toIntOrNull()
require(releaseVersionCode == null || (parsedReleaseVersionCode != null && parsedReleaseVersionCode in 1..2100000000)) {
    "formeWatchVersionCode must be an unused positive Play version code."
}
require(releaseVersionName == null || Regex("[0-9]+\\.[0-9]+\\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?").matches(releaseVersionName)) {
    "formeWatchVersionName must be an explicit release version."
}
val releaseStorePath = providers.environmentVariable("FORME_WEAR_KEYSTORE_PATH").orNull
val releaseStorePassword = providers.environmentVariable("FORME_WEAR_KEYSTORE_PASSWORD").orNull
val releaseKeyAlias = providers.environmentVariable("FORME_WEAR_KEY_ALIAS").orNull
val releaseKeyPassword = providers.environmentVariable("FORME_WEAR_KEY_PASSWORD").orNull
val hasReleaseSigning = listOf(releaseStorePath, releaseStorePassword, releaseKeyAlias, releaseKeyPassword).all { !it.isNullOrBlank() }

android {
    namespace = "com.eddie.forme.watch"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.eddie.forme"
        minSdk = 30
        targetSdk = 36
        versionCode = parsedReleaseVersionCode ?: 1
        versionName = releaseVersionName ?: "0.1.0"
    }
    signingConfigs {
        if (hasReleaseSigning) {
            create("formeRelease") {
                storeFile = file(releaseStorePath!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }
    buildTypes {
        getByName("release") {
            signingConfig = if (hasReleaseSigning) signingConfigs.getByName("formeRelease") else null
        }
    }
    buildFeatures { compose = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    testOptions { unitTests.isReturnDefaultValues = true }
}

// Check the resolved graph, including aggregate/abbreviated invocations, before
// any release artifact task runs. Tests/lint do not require private signing keys.
gradle.taskGraph.whenReady {
    val artifactTasks = setOf("bundleRelease", "assembleRelease", "packageRelease", "packageReleaseBundle", "signReleaseBundle")
    if (allTasks.any { it.project == project && it.name in artifactTasks }) {
        check(releaseVersionCode != null && releaseVersionName != null) {
            "Release packaging requires formeWatchVersionCode and formeWatchVersionName."
        }
        check(hasReleaseSigning && file(releaseStorePath!!).isFile) {
            "Release packaging requires the coordinated upload keystore and all FORME_WEAR signing inputs."
        }
    }
}
dependencies {
    constraints { implementation("androidx.fragment:fragment:1.8.6") { because("Wear transport transitively requests an old Fragment; Activity Result requires 1.3+") } }
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.ui:ui:1.8.3")
    implementation("androidx.compose.foundation:foundation:1.8.3")
    implementation("androidx.wear.compose:compose-material:1.5.0")
    implementation("androidx.wear.compose:compose-foundation:1.5.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("com.google.android.gms:play-services-wearable:19.0.0")
    implementation("androidx.health:health-services-client:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-guava:1.10.2")
    testImplementation("junit:junit:4.13.2")
}
