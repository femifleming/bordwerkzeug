; umleitung for Windows: the installer (Inno Setup 6). Built by CI:  iscc /DVersion=x.y.z /DSourceDir=<dir with umleitung.exe> umleitung.iss
#ifndef Version
  #define Version "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\build\umleitung_artefacts\Release"
#endif

[Setup]
AppId={{6A2E4D1C-5B7F-4C2B-9C1E-55A1D0E7F3B2}
AppName=umleitung
AppVersion={#Version}
AppPublisher=faltung
AppPublisherURL=https://github.com/femifleming/bordwerkzeug
DefaultDirName={autopf}\umleitung
DefaultGroupName=umleitung
UninstallDisplayIcon={app}\umleitung.exe
OutputBaseFilename=umleitung-Windows-setup
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19041
LicenseFile=
PrivilegesRequiredOverridesAllowed=dialog

[Files]
Source: "{#SourceDir}\umleitung.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\docs\umleitung Manual.pdf"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist

[Icons]
Name: "{group}\umleitung"; Filename: "{app}\umleitung.exe"
Name: "{group}\umleitung manual"; Filename: "{app}\umleitung Manual.pdf"
Name: "{autodesktop}\umleitung"; Filename: "{app}\umleitung.exe"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "a desktop icon"; Flags: unchecked

[Run]
Filename: "{app}\umleitung.exe"; Description: "open umleitung"; Flags: nowait postinstall skipifsilent
