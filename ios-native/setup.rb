# Ajoute au projet Xcode généré par Capacitor : le pont LiveActivity et l'extension MuscuLive (Dynamic Island).
require 'xcodeproj'
require 'fileutils'
root = File.expand_path('..', __dir__)
app = File.join(root, 'ios/App')
FileUtils.cp(%w[MuscuActivity.swift LiveActivityPlugin.swift].map { |f| File.join(__dir__, f) }, File.join(app, 'App'))
FileUtils.cp_r(File.join(__dir__, 'MuscuLive'), app)

scene = File.join(app, 'App/SceneDelegate.swift')
code = File.read(scene)
abort 'SceneDelegate.swift a changé : CAPBridgeViewController() introuvable' unless code.include?('CAPBridgeViewController()')
File.write(scene, code.sub('CAPBridgeViewController()', 'MuscuViewController()'))

plist = File.join(app, 'App/Info.plist')
info = Xcodeproj::Plist.read_from_path(plist)
info['NSSupportsLiveActivities'] = true
Xcodeproj::Plist.write_to_path(info, plist)

project = Xcodeproj::Project.open(File.join(app, 'App.xcodeproj'))
target = project.targets.find { |t| t.name == 'App' } or abort 'Cible App introuvable'
group = project.main_group.find_subpath('App', false) or abort 'Groupe App introuvable'
shared = group.new_reference('MuscuActivity.swift')
target.add_file_references([shared, group.new_reference('LiveActivityPlugin.swift')])

ext = project.new_target(:app_extension, 'MuscuLive', :ios, '16.2')
live = project.main_group.new_group('MuscuLive', 'MuscuLive')
ext.add_file_references([shared, live.new_reference('MuscuLive.swift')])
live.new_reference('Info.plist')
ext.frameworks_build_phase.clear # liens automatiques en Swift
ext.build_configurations.each do |c|
  c.build_settings.merge!(
    'PRODUCT_BUNDLE_IDENTIFIER' => 'fr.muscu.app.live', 'PRODUCT_NAME' => '$(TARGET_NAME)', 'INFOPLIST_FILE' => 'MuscuLive/Info.plist',
    'GENERATE_INFOPLIST_FILE' => 'NO', 'SWIFT_VERSION' => '5.0', 'TARGETED_DEVICE_FAMILY' => '1,2', 'SKIP_INSTALL' => 'YES',
    'IPHONEOS_DEPLOYMENT_TARGET' => '16.2', 'MARKETING_VERSION' => '1.0', 'CURRENT_PROJECT_VERSION' => '1', 'APPLICATION_EXTENSION_API_ONLY' => 'YES'
  )
end
target.add_dependency(ext)
embed = target.new_copy_files_build_phase('Embed App Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(ext.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
project.save
puts 'Extension MuscuLive ajoutée'
