; Connect to Aside installer (Inno Setup 6). Built by scripts/package.ps1, which sets CTA_VERSION, CTA_STAGE and CTA_OUT.
#define AppVersion GetEnv("CTA_VERSION")
#define StageDir GetEnv("CTA_STAGE")
#define OutDir GetEnv("CTA_OUT")

[Setup]
AppId={{6D3B9C57-0B8E-4E3A-9F55-2C0A5E6A1C41}
AppName=Connect to Aside
AppVersion={#AppVersion}
AppVerName=Connect to Aside {#AppVersion}
AppPublisher=Connect to Aside (independent project)
; the folder name stays lower case so existing tunnel profiles keep pointing at the same files
DefaultDirName={localappdata}\Programs\connect to aside
DefaultGroupName=Connect to Aside
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutDir}
OutputBaseFilename=connect-to-aside-setup-{#AppVersion}
SetupIconFile={#StageDir}\source\connect-to-aside.ico
WizardImageFile={#StageDir}\source\wizard-large-164.bmp,{#StageDir}\source\wizard-large-328.bmp
WizardSmallImageFile={#StageDir}\source\wizard-small-55.bmp,{#StageDir}\source\wizard-small-110.bmp
UninstallDisplayIcon={app}\ConnectToAside.exe
UninstallDisplayName=Connect to Aside {#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
WizardSizePercent=150
DisableProgramGroupPage=yes
CloseApplications=no

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"

[Tasks]
Name: "desktopicon"; Description: "바탕화면에 'Connect to Aside' 바로가기 만들기"
Name: "startup"; Description: "Windows 시작 시 자동 실행 (로그인하면 연결을 켜고 창은 트레이에 숨김)"; Flags: unchecked

[InstallDelete]
; earlier versions used lower-case shortcut names; remove them so the new names show with the right case
Type: files; Name: "{autoprograms}\connect to aside\*.lnk"
Type: dirifempty; Name: "{autoprograms}\connect to aside"

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "{#StageDir}\secure-tunnel\stop-running.ps1"; Flags: dontcopy
Source: "{#StageDir}\secure-tunnel\startup-settings.ps1"; Flags: dontcopy

[Icons]
Name: "{autoprograms}\Connect to Aside\Connect to Aside 시작 (Secure Tunnel)"; Filename: "{app}\ConnectToAside.exe"; WorkingDir: "{app}"
Name: "{autoprograms}\Connect to Aside\Connect to Aside 관리창"; Filename: "{app}\open-admin.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\ConnectToAside.exe"
Name: "{autoprograms}\Connect to Aside\Connect to Aside Secure Tunnel 설정"; Filename: "{app}\setup-secure-tunnel.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\ConnectToAside.exe"
Name: "{autoprograms}\Connect to Aside\Connect to Aside 시작 (공개 주소 모드, 고급)"; Filename: "{app}\start-connect-to-aside.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\ConnectToAside.exe"
Name: "{autoprograms}\Connect to Aside\사용 설명서"; Filename: "{app}\docs\QUICKSTART_WINDOWS.md"
Name: "{autodesktop}\Connect to Aside"; Filename: "{app}\ConnectToAside.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\ConnectToAside.exe"; WorkingDir: "{app}"; Description: "Connect to Aside 시작 (작업 표시줄 오른쪽 아래 트레이에서 실행됩니다)"; Flags: postinstall nowait skipifsilent

[Code]
const
  URL_CHATGPT = 'https://chatgpt.com/';
  URL_DEVMODE_HELP = 'https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt';
  URL_TUNNELS = 'https://platform.openai.com/settings/organization/tunnels';
  URL_APIKEYS = 'https://platform.openai.com/settings/organization/api-keys';
  URL_TUNNEL_GUIDE = 'https://developers.openai.com/api/docs/guides/secure-mcp-tunnels';
  URL_PLUGINS = 'https://chatgpt.com/plugins';
  URL_CONNECT_GUIDE = 'https://developers.openai.com/plugins/deploy/connect-chatgpt';
  NL = #13#10;

var
  Urls: TStringList;
  IntroPage, DevPage, TunnelPage, KeyHowPage, KeyPage, ProjectPage, DonePage: TWizardPage;
  KeepRadio, NewRadio, LaterRadio: TNewRadioButton;
  TunnelEdit: TNewEdit;
  KeyEdit: TPasswordEdit;
  AckCheck: TNewCheckBox;
  ProjectEdit: TNewEdit;
  ProjectSkip: TNewCheckBox;
  PresetApprove, PresetFull: TNewRadioButton;
  ResultLabel: TNewStaticText;
  ResultMemo: TNewMemo;
  ExistingTunnelId: String;
  AppWasRunning, TunnelRan, TunnelOk, ProjectRan, ProjectOk: Boolean;
  TunnelLog, ProjectMsg: String;
  StartupTaskLoaded: Boolean;

function SetEnvironmentVariable(lpName: String; lpValue: String): BOOL;
  external 'SetEnvironmentVariableW@kernel32.dll stdcall';
function DeleteEnvironmentVariable(lpName: String; lpValue: Cardinal): BOOL;
  external 'SetEnvironmentVariableW@kernel32.dll stdcall';

function DataDir: String;
begin
  Result := ExpandConstant('{%USERPROFILE}\.connect-to-aside');
end;

function PowerShellExe: String;
begin
  Result := ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe');
end;

function IsValidTunnelId(S: String): Boolean;
var
  I: Integer;
begin
  Result := (Length(S) = 39) and (Copy(S, 1, 7) = 'tunnel_');
  if Result then
    for I := 8 to 39 do
      if Pos(S[I], '0123456789abcdef') = 0 then
      begin
        Result := False;
        Exit;
      end;
end;

function ReadExistingTunnelId: String;
var
  S: AnsiString;
  P: Integer;
begin
  Result := '';
  if not (FileExists(DataDir + '\tunnel-profile.yaml') and FileExists(DataDir + '\tunnel-api-key.dpapi') and FileExists(DataDir + '\bin\tunnel-client.exe')) then
    Exit;
  Result := 'tunnel ID 확인 불가';
  if LoadStringFromFile(DataDir + '\tunnel-profile.yaml', S) then
  begin
    P := Pos('tunnel_id: "', S);
    if (P > 0) and IsValidTunnelId(Copy(S, P + 12, 39)) then
      Result := Copy(S, P + 12, 39);
  end;
end;

function HasRegisteredProject: Boolean;
var
  S: AnsiString;
begin
  Result := LoadStringFromFile(DataDir + '\config.json', S) and (Pos('"root"', S) > 0);
end;

procedure LinkClick(Sender: TObject);
var
  Code: Integer;
begin
  ShellExec('open', Urls[TComponent(Sender).Tag], '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

function AddText(Page: TWizardPage; Top: Integer; Text: String; Bold: Boolean): Integer;
var
  L: TNewStaticText;
begin
  L := TNewStaticText.Create(Page);
  L.Parent := Page.Surface;
  L.Left := 0;
  L.Top := Top;
  L.Width := Page.SurfaceWidth;
  L.AutoSize := False;
  L.WordWrap := True;
  L.ShowAccelChar := False;
  L.Caption := Text;
  if Bold then
    L.Font.Style := [fsBold];
  L.AdjustHeight;
  Result := Top + L.Height + ScaleY(6);
end;

function ShortUrl(Url: String): String;
begin
  Result := Url;
  if Copy(Result, 1, 8) = 'https://' then
    Delete(Result, 1, 8);
  if Length(Result) > 60 then
    Result := Copy(Result, 1, Pos('/', Result)) + '...';
end;

function AddLink(Page: TWizardPage; Top: Integer; Caption, Url: String): Integer;
var
  L: TNewStaticText;
begin
  L := TNewStaticText.Create(Page);
  L.Parent := Page.Surface;
  L.Left := ScaleX(12);
  L.Top := Top;
  L.ShowAccelChar := False;
  L.Caption := '→ ' + Caption + '  (' + ShortUrl(Url) + ')';
  L.Hint := Url;
  L.ShowHint := True;
  L.Font.Color := clBlue;
  L.Font.Style := [fsUnderline];
  L.Cursor := crHand;
  L.Tag := Urls.Add(Url);
  L.OnClick := @LinkClick;
  Result := Top + L.Height + ScaleY(6);
end;

function AddRadio(Page: TWizardPage; Top: Integer; Caption: String; var R: TNewRadioButton): Integer;
begin
  R := TNewRadioButton.Create(Page);
  R.Parent := Page.Surface;
  R.Left := 0;
  R.Top := Top;
  R.Width := Page.SurfaceWidth;
  R.Height := ScaleY(20);
  R.Caption := Caption;
  Result := Top + R.Height + ScaleY(4);
end;

procedure BrowseClick(Sender: TObject);
var
  Dir: String;
begin
  Dir := ProjectEdit.Text;
  if BrowseForFolder('ChatGPT가 다룰 작업 폴더를 고르세요.', Dir, True) then
  begin
    ProjectEdit.Text := Dir;
    ProjectSkip.Checked := False;
  end;
end;

procedure InitializeWizard;
var
  Y: Integer;
  L: TNewStaticText;
  B: TNewButton;
begin
  Urls := TStringList.Create;
  ExistingTunnelId := ReadExistingTunnelId;

  { ChatGPT connection overview and mode }
  IntroPage := CreateCustomPage(wpSelectDir, 'ChatGPT 연결 준비',
    'Connect to Aside는 웹 ChatGPT가 이 PC의 프로젝트 파일, 명령, Aside 브라우저를 다루게 해 주는 프로그램입니다.');
  Y := AddText(IntroPage, 0,
    'ChatGPT와는 OpenAI 공식 Secure MCP Tunnel로 연결합니다. 이 PC로 들어오는 공개 주소는 만들지 않고, 이 PC에서 OpenAI로 나가는 연결만 사용합니다.' + NL + NL +
    '다음 화면들에서 차례로 안내합니다.' + NL +
    '  1단계  ChatGPT 개발자 모드 켜기' + NL +
    '  2단계  OpenAI Platform에서 터널 만들기 (Tunnel ID 받기)' + NL +
    '  3단계  실행용 API 키 발급' + NL +
    '  4단계  키 입력과 보안 주의사항 확인' + NL +
    '  5단계  ChatGPT가 다룰 작업 폴더 등록' + NL +
    '  마지막  설치가 끝나면 ChatGPT에 앱을 연결하는 방법 안내' + NL + NL +
    '준비물: ChatGPT 계정, OpenAI Platform 조직 계정(터널을 만들 권한), 10분 정도의 시간', False);
  Y := Y + ScaleY(4);
  if ExistingTunnelId <> '' then
    Y := AddRadio(IntroPage, Y, '이미 설정된 연결을 그대로 사용 (' + ExistingTunnelId + ')', KeepRadio)
  else
    KeepRadio := nil;
  Y := AddRadio(IntroPage, Y, '지금 설정하기 (처음 설치라면 이 항목을 고르세요)', NewRadio);
  Y := AddRadio(IntroPage, Y, '나중에 설정하기 (시작 메뉴의 ''Connect to Aside Secure Tunnel 설정''으로 언제든 할 수 있습니다)', LaterRadio);
  if KeepRadio <> nil then
    KeepRadio.Checked := True
  else
    NewRadio.Checked := True;

  { step 1: developer mode }
  DevPage := CreateCustomPage(IntroPage.ID, '1단계: ChatGPT 개발자 모드 켜기',
    'Connect to Aside 같은 사용자 정의 앱은 ChatGPT의 개발자 모드에서 연결합니다.');
  Y := AddText(DevPage, 0,
    '1. 아래 링크로 ChatGPT를 열고 로그인합니다.' + NL +
    '2. 왼쪽 아래 프로필 이름을 누르고 [설정]을 엽니다.' + NL +
    '3. [보안 및 로그인(Security and login)]에서 [개발자 모드(Developer mode)]를 켭니다.' + NL + NL +
    '회사·기관 워크스페이스 계정이라면 관리자가 개발자 모드와 사용자 정의 앱을 허용해야 메뉴가 보일 수 있습니다. 메뉴 이름은 ChatGPT 화면 개편에 따라 조금 다를 수 있으니 아래 공식 도움말도 함께 확인하세요.', False);
  Y := AddLink(DevPage, Y, 'ChatGPT 열기', URL_CHATGPT);
  Y := AddLink(DevPage, Y, '개발자 모드 공식 도움말', URL_DEVMODE_HELP);

  { step 2: tunnel }
  TunnelPage := CreateCustomPage(DevPage.ID, '2단계: 터널 만들기',
    'OpenAI Platform에서 이 PC 전용 터널을 만들고 Tunnel ID를 복사합니다.');
  Y := AddText(TunnelPage, 0,
    '1. 아래 링크로 OpenAI Platform의 Tunnels 화면을 엽니다 (로그인 필요).' + NL +
    '2. [Create tunnel]을 누르고 알아보기 쉬운 이름을 정합니다 (예: my-pc-connect-to-aside).' + NL +
    '3. 연결 대상(워크스페이스)에 ChatGPT를 사용할 워크스페이스를 반드시 포함합니다. 빠뜨리면 나중에 ChatGPT에서 터널이 보이지 않습니다.' + NL +
    '4. 만들어진 터널의 ID를 복사해 아래 칸에 붙여 넣습니다. tunnel_ 로 시작하는 39자입니다.' + NL + NL +
    'Tunnels 메뉴나 [Create tunnel] 버튼이 보이지 않으면 조직 관리자에게 Tunnels "Read + Manage" 권한을 요청하세요. 권한이 반영되기까지 최대 30분 걸릴 수 있습니다. 터널 하나에는 PC 한 대만 연결하세요.', False);
  Y := AddLink(TunnelPage, Y, '터널 만들기 페이지 열기', URL_TUNNELS);
  Y := AddLink(TunnelPage, Y, 'Secure MCP Tunnel 공식 안내', URL_TUNNEL_GUIDE);
  L := TNewStaticText.Create(TunnelPage);
  L.Parent := TunnelPage.Surface;
  L.Top := Y + ScaleY(4);
  L.Caption := 'Tunnel ID:';
  TunnelEdit := TNewEdit.Create(TunnelPage);
  TunnelEdit.Parent := TunnelPage.Surface;
  TunnelEdit.Left := ScaleX(80);
  TunnelEdit.Top := Y;
  TunnelEdit.Width := TunnelPage.SurfaceWidth - ScaleX(80);

  { step 3: API key how-to }
  KeyHowPage := CreateCustomPage(TunnelPage.ID, '3단계: 실행용 API 키 발급',
    '터널을 실행할 때 쓰는 API 키를 권한을 좁혀서 발급합니다.');
  Y := AddText(KeyHowPage, 0,
    '1. 아래 링크로 OpenAI Platform의 API keys 화면을 엽니다.' + NL +
    '2. [Create new secret key](새 키 만들기)를 누르고 이름을 정합니다 (예: connect-to-aside-runtime).' + NL +
    '3. 권한(Permissions)은 [All]이 아니라 [Restricted]를 고르고, Tunnels 항목만 [Read]와 [Use]로 켭니다. 다른 권한은 켜지 않습니다.' + NL +
    '4. [Create secret key]를 누르면 키가 한 번만 표시됩니다. 바로 복사해 다음 화면에 붙여 넣으세요. 창을 닫으면 다시 볼 수 없습니다.' + NL + NL +
    '관리자 키(sk-admin- 로 시작)는 사용하지 마세요. 계속 켜 두는 연결에는 권한을 좁힌 실행용 키만 씁니다. 키 화면에 Tunnels 항목이 없으면 조직 관리자에게 권한을 요청하세요.', False);
  Y := AddLink(KeyHowPage, Y, 'API 키 발급 페이지 열기', URL_APIKEYS);
  Y := AddLink(KeyHowPage, Y, '권한과 키 설정 공식 안내', URL_TUNNEL_GUIDE);

  { step 4: key entry and warnings }
  KeyPage := CreateCustomPage(KeyHowPage.ID, '4단계: API 키 입력과 보안 주의사항',
    '키는 화면에 표시되지 않으며, 이 PC의 현재 Windows 계정으로만 풀 수 있게 암호화해 저장합니다.');
  Y := AddText(KeyPage, 0, '꼭 지켜 주세요', True);
  Y := AddText(KeyPage, Y,
    '• API 키는 비밀번호와 같습니다. ChatGPT를 포함한 채팅, 메신저, 이메일, 메모, 공유 문서, 스크린샷, GitHub·GitLab에 절대 붙여 넣거나 올리지 마세요.' + NL +
    '• 이 설치 프로그램은 키를 명령줄이나 로그에 남기지 않고, Windows 암호화(DPAPI)로 %USERPROFILE%\.connect-to-aside 폴더에만 저장합니다. 다른 사람이나 다른 PC로 복사되지 않습니다.' + NL +
    '• 키가 노출됐다고 의심되면 즉시 API keys 화면에서 그 키를 삭제(Revoke)하고 새로 발급한 뒤, 시작 메뉴의 ''Connect to Aside Secure Tunnel 설정''을 다시 실행하세요.' + NL +
    '• 키 사용 권한과 요금은 OpenAI 조직 설정을 따릅니다. Connect to Aside는 이 키로 AI 모델을 호출하지 않고 터널 연결에만 씁니다.', False);
  L := TNewStaticText.Create(KeyPage);
  L.Parent := KeyPage.Surface;
  L.Top := Y + ScaleY(4);
  L.Caption := 'API 키:';
  KeyEdit := TPasswordEdit.Create(KeyPage);
  KeyEdit.Parent := KeyPage.Surface;
  KeyEdit.Left := ScaleX(80);
  KeyEdit.Top := Y;
  KeyEdit.Width := KeyPage.SurfaceWidth - ScaleX(80);
  Y := Y + KeyEdit.Height + ScaleY(8);
  AckCheck := TNewCheckBox.Create(KeyPage);
  AckCheck.Parent := KeyPage.Surface;
  AckCheck.Top := Y;
  AckCheck.Width := KeyPage.SurfaceWidth;
  AckCheck.Height := ScaleY(20);
  AckCheck.Caption := '위 주의사항을 읽었고, 이 키를 다른 곳에 공유하지 않겠습니다.';

  { step 5: project folder }
  ProjectPage := CreateCustomPage(KeyPage.ID, '5단계: 작업 폴더 등록',
    'ChatGPT가 파일을 읽고 고칠 수 있는 폴더를 정합니다. 등록한 폴더 밖의 파일은 파일 도구로 다룰 수 없습니다.');
  Y := AddText(ProjectPage, 0,
    '작업할 프로젝트 폴더를 고르세요. 나중에 관리창(시작 메뉴 ''Connect to Aside 관리창'')에서 권한을 바꾸거나 폴더를 더 추가할 수 있습니다. 문서 폴더 전체처럼 넓은 범위보다 실제 작업 폴더만 등록하는 것을 권장합니다.', False);
  ProjectEdit := TNewEdit.Create(ProjectPage);
  ProjectEdit.Parent := ProjectPage.Surface;
  ProjectEdit.Top := Y;
  ProjectEdit.Width := ProjectPage.SurfaceWidth - ScaleX(100);
  B := TNewButton.Create(ProjectPage);
  B.Parent := ProjectPage.Surface;
  B.Left := ProjectPage.SurfaceWidth - ScaleX(92);
  B.Top := Y - ScaleY(1);
  B.Width := ScaleX(92);
  B.Height := ProjectEdit.Height + ScaleY(2);
  B.Caption := '찾아보기...';
  B.OnClick := @BrowseClick;
  Y := Y + ProjectEdit.Height + ScaleY(10);
  Y := AddText(ProjectPage, Y, '명령 실행 방식', True);
  Y := AddRadio(ProjectPage, Y, '파일 쓰기 + 명령은 실행 전에 관리창에서 승인 (권장)', PresetApprove);
  Y := AddRadio(ProjectPage, Y, '파일 쓰기 + 명령 즉시 실행 (익숙한 사용자용)', PresetFull);
  PresetApprove.Checked := True;
  Y := AddText(ProjectPage, Y + ScaleY(2),
    '명령은 이 PC의 Windows 사용자 권한으로 실행되며 샌드박스가 아닙니다. 등록한 폴더는 시작 위치일 뿐이라 명령이 다른 폴더나 네트워크에 접근하는 것까지 막지는 못합니다.', False);
  ProjectSkip := TNewCheckBox.Create(ProjectPage);
  ProjectSkip.Parent := ProjectPage.Surface;
  ProjectSkip.Top := Y;
  ProjectSkip.Width := ProjectPage.SurfaceWidth;
  ProjectSkip.Height := ScaleY(20);
  ProjectSkip.Caption := '지금은 폴더를 등록하지 않음 (이미 등록했거나 나중에 관리창에서 등록)';
  ProjectSkip.Checked := HasRegisteredProject;

  { after installation: result and ChatGPT app connection }
  DonePage := CreateCustomPage(wpInfoAfter, '마지막 단계: ChatGPT에 앱 연결',
    '설치와 설정 결과를 확인하고 ChatGPT에서 Connect to Aside 앱을 만드세요.');
  ResultLabel := TNewStaticText.Create(DonePage);
  ResultLabel.Parent := DonePage.Surface;
  ResultLabel.Width := DonePage.SurfaceWidth;
  ResultLabel.AutoSize := False;
  ResultLabel.WordWrap := True;
  ResultLabel.ShowAccelChar := False;
  ResultLabel.Font.Style := [fsBold];
  ResultLabel.Height := ScaleY(36);
  Y := AddText(DonePage, ScaleY(44),
    '1. 아래 링크로 ChatGPT의 앱(Plugins) 화면을 열고 [+]를 누릅니다.' + NL +
    '2. 이름(예: Connect to Aside)을 넣고 연결 방식(Connection)에서 [Tunnel]을 고른 뒤 방금 만든 터널을 선택합니다. 서버 URL은 넣지 않습니다.' + NL +
    '3. [Create] 또는 [Scan Tools]로 도구 목록이 보이면 저장합니다.' + NL +
    '4. 새 대화를 열고 입력창의 [+] 메뉴 → 개발자 모드에서 Connect to Aside를 켭니다.' + NL +
    '5. "runtime_status 도구로 연결 상태를 알려줘"라고 입력해 연결을 확인합니다.' + NL +
    '터널이 목록에 없으면 터널의 워크스페이스 연결, 계정의 Tunnels 권한, 같은 Tunnel ID인지 확인하세요.', False);
  Y := AddLink(DonePage, Y, 'ChatGPT 앱(Plugins) 화면 열기', URL_PLUGINS);
  Y := AddLink(DonePage, Y, '앱 연결과 시험 공식 안내', URL_CONNECT_GUIDE);
  { setup output (shown only when there is something to show) }
  ResultMemo := TNewMemo.Create(DonePage);
  ResultMemo.Parent := DonePage.Surface;
  ResultMemo.Top := Y + ScaleY(4);
  ResultMemo.Width := DonePage.SurfaceWidth;
  ResultMemo.Height := DonePage.SurfaceHeight - ResultMemo.Top;
  ResultMemo.ReadOnly := True;
  ResultMemo.ScrollBars := ssVertical;

  { unattended install: /TUNNELID=... with the key in the CTA_SETUP_API_KEY environment variable, /PROJECT=..., /PRESET=full-access }
  if WizardSilent then
  begin
    if ExpandConstant('{param:TUNNELID|}') <> '' then
    begin
      NewRadio.Checked := True;
      TunnelEdit.Text := Lowercase(Trim(ExpandConstant('{param:TUNNELID|}')));
      KeyEdit.Text := GetEnv('CTA_SETUP_API_KEY');
    end
    else if KeepRadio = nil then
      LaterRadio.Checked := True;
    ProjectEdit.Text := ExpandConstant('{param:PROJECT|}');
    ProjectSkip.Checked := ProjectEdit.Text = '';
    PresetFull.Checked := CompareText(ExpandConstant('{param:PRESET|}'), 'full-access') = 0;
  end;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := False;
  if (PageID = DevPage.ID) or (PageID = TunnelPage.ID) or (PageID = KeyHowPage.ID) or (PageID = KeyPage.ID) then
    Result := not NewRadio.Checked;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Id, Key: String;
begin
  Result := True;
  if CurPageID = TunnelPage.ID then
  begin
    Id := Lowercase(Trim(TunnelEdit.Text));
    TunnelEdit.Text := Id;
    if not IsValidTunnelId(Id) then
    begin
      MsgBox('Tunnel ID 형식이 맞지 않습니다.' + NL + NL +
        'tunnel_ 뒤에 영문 소문자와 숫자 32자가 붙은 형태입니다.' + NL + '예: tunnel_0123456789abcdef0123456789abcdef' + NL + NL +
        'OpenAI Platform의 Tunnels 화면에서 ID를 다시 복사해 붙여 넣으세요.', mbError, MB_OK);
      Result := False;
    end;
  end
  else if CurPageID = KeyPage.ID then
  begin
    Key := Trim(KeyEdit.Text);
    if Copy(Key, 1, 9) = 'sk-admin-' then
    begin
      MsgBox('관리자 키(sk-admin-)는 사용할 수 없습니다.' + NL + '3단계 안내대로 Tunnels Read + Use 권한만 준 실행용 키를 새로 발급해 주세요.', mbError, MB_OK);
      Result := False;
    end
    else if (Length(Key) < 20) or (Pos(' ', Key) > 0) then
    begin
      MsgBox('API 키가 올바르지 않습니다. 키 전체를 공백 없이 붙여 넣었는지 확인하세요.', mbError, MB_OK);
      Result := False;
    end
    else if (Copy(Key, 1, 3) <> 'sk-') and (MsgBox('OpenAI API 키는 보통 sk- 로 시작합니다. 이 값으로 계속할까요?', mbConfirmation, MB_YESNO) <> IDYES) then
      Result := False
    else if not AckCheck.Checked then
    begin
      MsgBox('보안 주의사항을 읽고 확인란을 선택해 주세요.', mbInformation, MB_OK);
      Result := False;
    end;
  end
  else if CurPageID = ProjectPage.ID then
  begin
    if (not ProjectSkip.Checked) and not DirExists(Trim(ProjectEdit.Text)) then
    begin
      MsgBox('작업 폴더를 고르거나 "지금은 폴더를 등록하지 않음"을 선택하세요.', mbInformation, MB_OK);
      Result := False;
    end;
  end;
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
var
  Mode, Project: String;
begin
  if NewRadio.Checked then
    Mode := '새로 설정: ' + TunnelEdit.Text + ' (설치 중 tunnel-client 내려받기, 키 암호화 저장, 연결 점검)'
  else if (KeepRadio <> nil) and KeepRadio.Checked then
    Mode := '기존 설정 유지: ' + ExistingTunnelId
  else
    Mode := '나중에 설정 (시작 메뉴 ''Connect to Aside Secure Tunnel 설정'')';
  if ProjectSkip.Checked then
    Project := '등록하지 않음'
  else if PresetFull.Checked then
    Project := Trim(ProjectEdit.Text) + ' (파일 쓰기, 명령 즉시 실행)'
  else
    Project := Trim(ProjectEdit.Text) + ' (파일 쓰기, 명령은 승인 후 실행)';
  Result := '';
  if MemoDirInfo <> '' then
    Result := MemoDirInfo + NewLine + NewLine;
  Result := Result + 'ChatGPT 연결 (Secure Tunnel):' + NewLine + Space + Mode + NewLine + NewLine + '작업 폴더:' + NewLine + Space + Project;
  if MemoTasksInfo <> '' then
    Result := Result + NewLine + NewLine + MemoTasksInfo;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
  Params: String;
begin
  Result := '';
  ExtractTemporaryFile('stop-running.ps1');
  Params := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\stop-running.ps1') + '" -AppDir "' + ExpandConstant('{app}') + '"';
  if Exec(PowerShellExe, Params + ' -CheckOnly', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 10) then
  begin
    AppWasRunning := True;
    if not WizardSilent then
      if MsgBox('Connect to Aside가 실행 중입니다. 설치를 위해 잠시 종료하고, 설치가 끝나면 다시 시작합니다. 그동안 ChatGPT 연결이 끊깁니다.' + NL + NL +
        'ChatGPT에서 진행 중인 작업이 있다면 [아니요]를 누르고, 작업이 끝난 뒤 다시 설치하세요.' + NL + NL + '지금 종료하고 설치할까요?', mbConfirmation, MB_YESNO) <> IDYES then
      begin
        Result := '설치를 취소했습니다. Connect to Aside 작업이 끝난 뒤 다시 실행하세요.';
        Exit;
      end;
    if not Exec(PowerShellExe, Params, '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then
      Result := 'Connect to Aside를 종료하지 못했습니다. 트레이 아이콘에서 [완전히 종료]를 누른 뒤 다시 설치하세요.';
  end;
end;

function JoinLines(Lines: TArrayOfString; From: Integer): String;
var
  I: Integer;
begin
  Result := '';
  if From < 0 then
    From := 0;
  for I := From to GetArrayLength(Lines) - 1 do
    Result := Result + Lines[I] + NL;
end;

procedure RunTunnelSetup;
var
  Output: TExecOutput;
  Code: Integer;
  Params: String;
begin
  WizardForm.StatusLabel.Caption := 'Secure Tunnel 설정 중: tunnel-client 내려받기, 키 암호화 저장, 연결 점검...';
  SetEnvironmentVariable('CTA_SETUP_API_KEY', Trim(KeyEdit.Text));
  KeyEdit.Text := '';
  Params := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\secure-tunnel\setup-secure-tunnel.ps1') + '" -TunnelId ' + TunnelEdit.Text + ' -ApiKeyFromEnv';
  try
    if not ExecAndCaptureOutput(PowerShellExe, Params, ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code, Output) then
      Code := -1;
  finally
    DeleteEnvironmentVariable('CTA_SETUP_API_KEY', 0);
  end;
  TunnelRan := True;
  TunnelOk := Code = 0;
  TunnelLog := JoinLines(Output.StdOut, GetArrayLength(Output.StdOut) - 30) + JoinLines(Output.StdErr, GetArrayLength(Output.StdErr) - 15);
  Log('Secure Tunnel setup exit code ' + IntToStr(Code));
end;

procedure RegisterProject;
var
  Output: TExecOutput;
  Code: Integer;
  Dir, Preset: String;
begin
  WizardForm.StatusLabel.Caption := '작업 폴더 등록 중...';
  Dir := RemoveBackslashUnlessRoot(Trim(ProjectEdit.Text));
  if Copy(Dir, Length(Dir), 1) = '\' then
    Dir := Dir + '.';
  if PresetFull.Checked then
    Preset := 'full-access'
  else
    Preset := 'full-write';
  if not ExecAndCaptureOutput(ExpandConstant('{app}\runtime\node.exe'), '"' + ExpandConstant('{app}\app\dist\cli.js') + '" project add "' + Dir + '" --preset ' + Preset,
    ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code, Output) then
    Code := -1;
  ProjectRan := True;
  ProjectOk := Code = 0;
  ProjectMsg := JoinLines(Output.StdErr, 0);
  if (not ProjectOk) and (Pos('already registered', ProjectMsg) > 0) then
  begin
    ProjectOk := True;
    ProjectMsg := '이미 등록된 폴더입니다.';
  end;
  Log('project add exit code ' + IntToStr(Code));
end;

function HasParam(Name: String): Boolean;
var
  I: Integer;
begin
  Result := False;
  for I := 1 to ParamCount do
    if CompareText(ParamStr(I), Name) = 0 then
      Result := True;
end;

function SkipPostInstallStart: Boolean;
var
  I: Integer;
  S: String;
begin
  Result := False;
  for I := 1 to ParamCount do
  begin
    S := Uppercase(ParamStr(I));
    if (S = '/NOSTART') or (Pos('/NOSTART=', S) = 1) then
      Result := True;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Code: Integer;
  StartupMode: String;
begin
  if CurStep = ssPostInstall then
  begin
    { A silent upgrade preserves the live choice unless /AUTOSTART is explicit. }
    StartupMode := ExpandConstant('{param:AUTOSTART|}');
    if not WizardSilent then
    begin
      if WizardIsTaskSelected('startup') then StartupMode := 'enable'
      else StartupMode := 'disable';
    end;
    if (StartupMode = 'enable') or (StartupMode = 'disable') then
      if not Exec(PowerShellExe, '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\secure-tunnel\startup-settings.ps1') + '" -Mode ' + StartupMode,
        ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then
        MsgBox('Windows 자동 실행 설정을 저장하지 못했습니다. 설치 후 프로그램 창에서 다시 선택하세요.', mbError, MB_OK);
    if NewRadio.Checked and (TunnelEdit.Text <> '') then
      RunTunnelSetup;
    if not ProjectSkip.Checked then
      RegisterProject;
  end
  else if (CurStep = ssDone) and WizardSilent and AppWasRunning and not SkipPostInstallStart then
  begin
    { An automatic update restarts the app hidden in the tray, as it was before. }
    if HasParam('/UPDATEHIDDEN') then
      Exec(ExpandConstant('{app}\ConnectToAside.exe'), '--startup', ExpandConstant('{app}'), SW_SHOWNORMAL, ewNoWait, Code)
    else
      Exec(ExpandConstant('{app}\ConnectToAside.exe'), '', ExpandConstant('{app}'), SW_SHOWNORMAL, ewNoWait, Code);
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
var
  Text: String;
  Output: TExecOutput;
  Code: Integer;
begin
  if (CurPageID = wpSelectTasks) and not StartupTaskLoaded then
  begin
    StartupTaskLoaded := True;
    ExtractTemporaryFile('startup-settings.ps1');
    { Only change this checkbox; keep the user's desktop shortcut choice. }
    WizardForm.TasksList.Checked[1] := False;
    if FileExists(ExpandConstant('{app}\ConnectToAside.exe')) then
      if ExecAndCaptureOutput(PowerShellExe, '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\startup-settings.ps1') + '" -Mode status -AppDir "' + ExpandConstant('{app}') + '"',
        '', SW_HIDE, ewWaitUntilTerminated, Code, Output) and (Code = 0) then
        if GetArrayLength(Output.StdOut) > 0 then
          WizardForm.TasksList.Checked[1] := Pos('"enabled":true', Output.StdOut[0]) > 0;
  end;
  if CurPageID <> DonePage.ID then
    Exit;
  if TunnelRan and TunnelOk then
    Text := 'Secure Tunnel 설정 완료: 키를 암호화해 저장했고 터널 점검을 통과했습니다.'
  else if TunnelRan then
    Text := 'Secure Tunnel 설정 실패: 아래 내용을 확인한 뒤 시작 메뉴의 ''Connect to Aside Secure Tunnel 설정''으로 다시 시도하세요.'
  else if (KeepRadio <> nil) and KeepRadio.Checked then
    Text := '기존 Secure Tunnel 설정을 그대로 사용합니다 (' + ExistingTunnelId + ').'
  else
    Text := 'Secure Tunnel은 아직 설정하지 않았습니다. 시작 메뉴의 ''Connect to Aside Secure Tunnel 설정''을 실행하세요.';
  if ProjectRan and ProjectOk then
    Text := Text + ' 작업 폴더를 등록했습니다.'
  else if ProjectRan then
    Text := Text + ' 작업 폴더 등록 실패: 관리창에서 다시 등록하세요.';
  ResultLabel.Caption := Text;
  ResultMemo.Text := TunnelLog + ProjectMsg;
  ResultMemo.Visible := (TunnelLog + ProjectMsg) <> '';
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
  begin
    RegDeleteValue(HKCU64, 'Software\Microsoft\Windows\CurrentVersion\Run', 'ConnectToAside');
    RegDeleteValue(HKCU64, 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', 'ConnectToAside');
  end;
end;

