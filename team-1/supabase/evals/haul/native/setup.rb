# Run inside the temporary fixture directory with CocoaPods' xcodeproj installed.
require 'xcodeproj'

project = Xcodeproj::Project.new('ReceiptReplay.xcodeproj')
target = project.new_target(:application, 'ReceiptReplay', :ios, '16.4')
%w[Replay.swift ReceiptTextReader.swift].each do |file|
  target.source_build_phase.add_file_reference(project.main_group.new_file(file))
end
fixtures = project.main_group.new_file('fixtures')
fixtures.last_known_file_type = 'folder'
target.resources_build_phase.add_file_reference(fixtures)

Xcodeproj::Plist.write_to_path({
  'UIApplicationSceneManifest' => {
    'UIApplicationSupportsMultipleScenes' => false,
    'UISceneConfigurations' => {
      'UIWindowSceneSessionRoleApplication' => [{
        'UISceneConfigurationName' => 'Replay',
        'UISceneDelegateClassName' => '$(PRODUCT_MODULE_NAME).ReplayScene',
      }],
    },
  },
}, 'Replay-Info.plist')

target.build_configurations.each do |config|
  config.build_settings.merge!({
    'GENERATE_INFOPLIST_FILE' => 'YES',
    'INFOPLIST_FILE' => 'Replay-Info.plist',
    'INFOPLIST_KEY_UILaunchScreen_Generation' => 'YES',
    'PRODUCT_BUNDLE_IDENTIFIER' => ENV.fetch('REPLAY_BUNDLE_ID'),
    'SWIFT_VERSION' => '5.0',
    'CODE_SIGN_STYLE' => 'Automatic',
    'TARGETED_DEVICE_FAMILY' => '1',
  })
end
project.save

File.write('Podfile', <<~PODFILE)
  platform :ios, '16.4'
  target 'ReceiptReplay' do
    pod 'GoogleMLKit/TextRecognition', '8.0.0'
  end
PODFILE
