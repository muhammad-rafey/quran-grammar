Pod::Spec.new do |s|
  s.name           = 'TextDrawing'
  s.version        = '1.0.0'
  s.summary        = 'Corrects how TextKit lays out and draws the texts of React Native.'
  s.license        = { type: 'Proprietary' }
  s.author         = 'Quran Grammar'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { ios: '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
