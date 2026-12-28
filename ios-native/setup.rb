# Ajoute au projet Xcode généré par Capacitor : le pont LiveActivity et l'extension MuscuLive (Dynamic Island).
require 'xcodeproj'
require 'fileutils'
require 'json'
root = File.expand_path('..', __dir__)
app = File.join(root, 'ios/App')
demo = ENV['DEMO'] == '1'
FileUtils.cp(%w[MuscuActivity.swift MuscuStore.swift MuscuWidgetViews.swift LiveActivityPlugin.swift RestSoundPlugin.swift MajPlugin.swift MusicPlugin.swift MuscuBridge.swift BridgeServer.swift muscu.entitlements].map { |f| File.join(__dir__, f) }, File.join(app, 'App'))
FileUtils.cp_r(File.join(__dir__, 'MuscuLive'), app)

scene = File.join(app, 'App/SceneDelegate.swift')
code = File.read(scene)
abort 'SceneDelegate.swift a changé : CAPBridgeViewController() introuvable' unless code.include?('CAPBridgeViewController()')
File.write(scene, code.sub('CAPBridgeViewController()', 'MuscuViewController()'))

plist = File.join(app, 'App/Info.plist')
info = Xcodeproj::Plist.read_from_path(plist)
info['NSSupportsLiveActivities'] = true
info['UIBackgroundModes'] = ['audio'] # la sonnerie de fin de repos doit partir écran verrouillé
info['NSAppleMusicUsageDescription'] = 'Pour afficher et piloter ta musique pendant la séance.'
info['MuscuNatif'] = JSON.parse(File.read(File.join(root, 'version.json')))['natif']
info['MuscuMaj'] = demo ? 'http://localhost:8099/' : 'https://cel1911.github.io/app-muscu-/'
info['NSAppTransportSecurity'] = { 'NSAllowsLocalNetworking' => true } if demo
info['MuscuSansPartage'] = true if demo
Xcodeproj::Plist.write_to_path(info, plist)

project = Xcodeproj::Project.open(File.join(app, 'App.xcodeproj'))
target = project.targets.find { |t| t.name == 'App' } or abort 'Cible App introuvable'
group = project.main_group.find_subpath('App', false) or abort 'Groupe App introuvable'
shared = %w[MuscuActivity.swift MuscuStore.swift MuscuBridge.swift].map { |f| group.new_reference(f) }
views = group.new_reference('MuscuWidgetViews.swift')
target.add_file_references(shared + [group.new_reference('LiveActivityPlugin.swift'), group.new_reference('RestSoundPlugin.swift'), group.new_reference('MajPlugin.swift'), group.new_reference('MusicPlugin.swift'), group.new_reference('BridgeServer.swift')])
target.build_configurations.each { |c| c.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'App/muscu.entitlements' }

# Icône en couches (Icon Composer) : iOS 26 et suivants la rendent en Liquid Glass, y compris en mode transparent
FileUtils.cp_r(File.join(__dir__, 'AppIcon.icon'), File.join(app, 'App'))
icon = group.new_reference('AppIcon.icon')
icon.last_known_file_type = 'folder.iconcomposer.icon'
target.add_resources([icon])
FileUtils.cp(File.join(root, 'icons/icon-1024.png'), File.join(app, 'App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'))

FileUtils.cp(Dir[File.join(__dir__, 'sons/*.wav')], File.join(app, 'App'))
target.add_resources(%w[repos.wav silence.wav].map { |f| group.new_reference(f) })

ext = project.new_target(:app_extension, 'MuscuLive', :ios, '17.0')
live = project.main_group.new_group('MuscuLive', 'MuscuLive')
knight = live.new_reference('cavalier.jpg')
ext.add_file_references(shared + [views, live.new_reference('MuscuLive.swift'), live.new_reference('MuscuWidgets.swift')])
ext.add_resources([knight])
live.new_reference('Info.plist')
ext.frameworks_build_phase.clear # liens automatiques en Swift
ext.build_configurations.each do |c|
  c.build_settings.merge!(
    'PRODUCT_BUNDLE_IDENTIFIER' => 'fr.muscu.app.live', 'PRODUCT_NAME' => '$(TARGET_NAME)', 'INFOPLIST_FILE' => 'MuscuLive/Info.plist',
    'GENERATE_INFOPLIST_FILE' => 'NO', 'SWIFT_VERSION' => '5.0', 'TARGETED_DEVICE_FAMILY' => '1,2', 'SKIP_INSTALL' => 'YES',
    'IPHONEOS_DEPLOYMENT_TARGET' => '17.0', 'CODE_SIGN_ENTITLEMENTS' => 'App/muscu.entitlements', 'MARKETING_VERSION' => '1.0', 'CURRENT_PROJECT_VERSION' => '1', 'APPLICATION_EXTENSION_API_ONLY' => 'YES'
  )
end
target.add_dependency(ext)
embed = target.new_copy_files_build_phase('Embed App Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(ext.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
if demo # compilation d'essai : rendu des widgets et séance fictive
  live_plist = File.join(app, 'MuscuLive/Info.plist')
  Xcodeproj::Plist.write_to_path(Xcodeproj::Plist.read_from_path(live_plist).merge('MuscuSansPartage' => true), live_plist)
  FileUtils.cp(File.join(__dir__, 'demo/Demo.swift'), File.join(app, 'App'))
  target.add_file_references([views, group.new_reference('Demo.swift')])
  target.add_resources([knight])
  target.build_configurations.each { |c| c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '17.0' }
  delegate = File.join(app, 'App/AppDelegate.swift')
  File.write(delegate, File.read(delegate).sub('return true', "Demo.run()\n        return true"))
  www = File.join(app, 'App/public')
  FileUtils.cp(File.join(__dir__, 'demo/demo.js'), www)
  index = File.join(www, 'index.html')
  File.write(index, File.read(index).sub('</body>', '<script src="demo.js"></script></body>'))
end
project.save
puts 'Extension MuscuLive ajoutée'
