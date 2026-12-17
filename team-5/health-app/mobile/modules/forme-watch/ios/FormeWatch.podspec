Pod::Spec.new do |s|
  s.name = 'FormeWatch'
  s.version = '0.1.0'
  s.summary = 'Private Forme watch transport'
  s.description = 'Account-bound WatchConnectivity transport and durable result inbox.'
  s.license = { :type => 'UNLICENSED' }
  s.author = 'Forme'
  s.homepage = 'https://github.com/Eddie-H-Lin/INF2573H-Vibe5'
  s.source = { :git => 'https://github.com/Eddie-H-Lin/INF2573H-Vibe5.git' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WatchConnectivity'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
