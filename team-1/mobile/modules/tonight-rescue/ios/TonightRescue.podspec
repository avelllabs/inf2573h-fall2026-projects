Pod::Spec.new do |s|
  s.name           = 'TonightRescue'
  s.version        = '1.0.0'
  s.summary        = "Starts and updates FridgePal's Tonight's rescue Live Activity"
  s.author         = 'FridgePal'
  s.homepage       = 'https://fridgepal.expo.app'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
