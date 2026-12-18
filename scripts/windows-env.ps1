$root = Split-Path $PSScriptRoot -Parent
$toolRoot=Join-Path $root '.local'
$rustBin=Join-Path $toolRoot 'rustup\toolchains\stable-x86_64-pc-windows-msvc\bin'
if (Test-Path -LiteralPath "$rustBin\cargo.exe") {
  $env:RUSTUP_HOME=Join-Path $toolRoot 'rustup'
  $env:CARGO_HOME=Join-Path $toolRoot 'cargo'
  $env:Path="$rustBin;$env:CARGO_HOME\bin;$env:Path"
}

$sdk=Join-Path $toolRoot 'microsoft.windows.sdk.cpp\c'
$sdkLib=Join-Path $toolRoot 'microsoft.windows.sdk.cpp.x64\c'
if (Test-Path -LiteralPath "$sdkLib\um\x64\kernel32.lib") {
  $vswhere="${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
  $vs = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
  if (!$vs) { throw 'Instale as ferramentas C++ x64 do Visual Studio.' }
  $vc = (Get-ChildItem -Directory -LiteralPath "$vs\VC\Tools\MSVC" | Sort-Object Name -Descending | Select-Object -First 1).FullName
  $sdkVersion=(Get-ChildItem -Directory -LiteralPath "$sdk\Include" | Sort-Object Name -Descending | Select-Object -First 1).Name
  $inc="$sdk\Include\$sdkVersion"
  $env:Path="$vc\bin\Hostx64\x64;$sdk\bin\$sdkVersion\x64;$env:Path"
  $env:LIB="$vc\lib\x64;$sdkLib\um\x64;$sdkLib\ucrt\x64"
  $env:INCLUDE="$vc\include;$inc\ucrt;$inc\shared;$inc\um;$inc\winrt;$inc\cppwinrt"
  $env:WindowsSdkDir="$sdk\"
  $env:WindowsSDKVersion="$sdkVersion\"
  $env:VCToolsInstallDir="$vc\"
  $env:VCINSTALLDIR="$vs\VC\"
  $env:VSINSTALLDIR="$vs\"
  $env:VSCMD_ARG_TGT_ARCH='x64'
  $env:VSCMD_ARG_HOST_ARCH='x64'
}
