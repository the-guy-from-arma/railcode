!macro customInit
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}" "DisplayVersion"
  StrCmp $0 "" noPreviousThunderLink
  MessageBox MB_OKCANCEL|MB_ICONQUESTION "ThunderLink Code $0 is installed. Continue to replace it with ${VERSION}? Your projects, settings and sessions will be preserved." IDOK noPreviousThunderLink
  Abort
  noPreviousThunderLink:
!macroend
