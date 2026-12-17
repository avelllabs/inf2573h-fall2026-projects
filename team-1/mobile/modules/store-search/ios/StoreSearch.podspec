Pod::Spec.new do |s|
  s.name = 'StoreSearch'
  s.version = '0.1.0'
  s.summary = 'Finds grocery stores near a point with Apple Maps (MapKit)'
  s.author = 'FridgePal'
  s.homepage = 'https://fridgepal.expo.app'
  s.license = 'MIT'
  s.platforms = { :ios => '16.4' }
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'MapKit'
  s.source_files = '*.swift'
end
