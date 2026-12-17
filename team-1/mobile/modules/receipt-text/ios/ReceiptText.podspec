Pod::Spec.new do |s|
  s.name = 'ReceiptText'
  s.version = '0.1.0'
  s.summary = "Reads grocery receipts on-device using Google's ML Kit"
  s.author = 'FridgePal'
  s.homepage = 'https://fridgepal.expo.app'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'

  # The Latin SDK lacks an arm64 iOS simulator slice. Enable it for device builds.
  if ENV['FRIDGEPAL_MLKIT_RECEIPTS'] == '1'
    s.dependency 'GoogleMLKit/TextRecognition', '8.0.0'
  end
end
