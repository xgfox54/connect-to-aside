#define AppVersion GetEnv("CTA_VERSION")
#define StageDir GetEnv("CTA_STAGE")
#define OutDir GetEnv("CTA_OUT")

[Setup]
AppId={{6D3B9C57-0B8E-4E3A-9F55-2C0A5E6A1C41}
AppName=connect to aside
AppVersion={#AppVersion}
AppPublisher=connect to aside (independent project)
DefaultDirName={localappdata}\Programs\connect to aside
DefaultGroupName=connect to aside
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutDir}
OutputBaseFilename=connect-to-aside-setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
DisableProgramGroupPage=yes
UninstallDisplayName=connect to aside {#AppVersion}

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"

[Tasks]
Name: "desktopicon"; Description: "바탕화면에 'connect to aside 앱 (Secure Tunnel)' 바로가기 만들기"; Flags: unchecked

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\connect to aside\connect to aside 시작"; Filename: "{app}\start-connect-to-aside.cmd"; WorkingDir: "{app}"
Name: "{autoprograms}\connect to aside\connect to aside 관리창"; Filename: "{app}\open-admin.cmd"; WorkingDir: "{app}"
Name: "{autoprograms}\connect to aside\connect to aside 시작 (Secure Tunnel)"; Filename: "{app}\ConnectToAside.exe"; WorkingDir: "{app}"
Name: "{autoprograms}\connect to aside\connect to aside Secure Tunnel 설정"; Filename: "{app}\setup-secure-tunnel.cmd"; WorkingDir: "{app}"
Name: "{autoprograms}\connect to aside\사용 설명서"; Filename: "{app}\docs\QUICKSTART_WINDOWS.md"
Name: "{autodesktop}\connect to aside 앱 (Secure Tunnel)"; Filename: "{app}\ConnectToAside.exe"; WorkingDir: "{app}"; Tasks: desktopicon
