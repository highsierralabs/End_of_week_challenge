# Run in a separate PowerShell 7 process on Windows after npm ci and npm run build.
# No Android downloads, APK installs, AVD listing or physical-device discovery.
param(
    [string]$Sdk = (Join-Path $env:LOCALAPPDATA 'Android/Sdk'),
    [ValidateSet('visit','talkback','reader')][string]$Mode = 'visit'
)
$ErrorActionPreference='Stop'
$project=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$emulator=Join-Path $Sdk 'emulator/emulator.exe'
$adb=Join-Path $Sdk 'platform-tools/adb.exe'
$image='system-images/android-36.1/google_apis_playstore/x86_64/'
foreach ($required in @($emulator,$adb,(Join-Path $Sdk ($image+'system.img')),(Join-Path $project 'dist/station-manifest.json'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw 'Build dist and provide the installed Android 36.1 x86_64 Play image, emulator and platform tools.' }
}
$os=Get-CimInstance Win32_OperatingSystem
$cpu=Get-CimInstance Win32_ComputerSystem
$tempPath=[IO.Path]::GetTempPath()
$drive=Get-PSDrive -Name ([IO.Path]::GetPathRoot($tempPath).Substring(0,1))
if ($os.FreePhysicalMemory -lt 6MB -or $cpu.NumberOfLogicalProcessors -lt 4 -or $drive.Free -lt 8GB) {throw 'Insufficient free RAM, CPU or disk for this optional visit.'}
$accel=& $emulator -accel-check
if ($LASTEXITCODE -ne 0 -or ($accel -join ' ') -notmatch 'usable') {throw 'The installed Android hypervisor is unavailable.'}
$serverPort=5048
$consolePort=5580
$serial="emulator-$consolePort"
$debugPort=8350
$occupied=Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object LocalPort -in @($serverPort,$consolePort,($consolePort+1),8349,$debugPort)
if ($occupied) {throw 'The dedicated visit ports are in use. Leave those processes alone.'}
$stage=(New-Item -ItemType Directory -Path (Join-Path $tempPath ('night-clerk-android-'+[guid]::NewGuid().ToString('n')))).FullName
$marker=Join-Path $stage 'temporary-visit.marker'
Set-Content -LiteralPath $marker -Value 'Night Clerk optional Android visit' -Encoding ascii
$prior=@{}
$startedAdb=$false
$guest=$null
try {
    $avdRoot=(New-Item -ItemType Directory -Path (Join-Path $stage 'avd')).FullName
    $device=(New-Item -ItemType Directory -Path (Join-Path $avdRoot 'NightClerkVisit.avd')).FullName
    $prefs=(New-Item -ItemType Directory -Path (Join-Path $stage 'user')).FullName
    $scratch=(New-Item -ItemType Directory -Path (Join-Path $stage 'tmp')).FullName
    $vars=@{ANDROID_AVD_HOME=$avdRoot;ANDROID_USER_HOME=$prefs;ANDROID_EMULATOR_HOME=$prefs;ANDROID_SDK_HOME=$stage;ANDROID_SDK_ROOT=$Sdk;ANDROID_HOME=$Sdk;ANDROID_ADB_SERVER_PORT="$serverPort";ADB_LOCAL_TRANSPORT_MAX_PORT='1';TEMP=$scratch;TMP=$scratch}
    foreach($pair in $vars.GetEnumerator()){
        $prior[$pair.Key]=[Environment]::GetEnvironmentVariable($pair.Key,'Process')
        [Environment]::SetEnvironmentVariable($pair.Key,$pair.Value,'Process')
    }
    Set-Content -LiteralPath (Join-Path $avdRoot 'NightClerkVisit.ini') -Encoding ascii -Value @('avd.ini.encoding=UTF-8',"path=$device",'target=android-36.1')
    Set-Content -LiteralPath (Join-Path $device 'config.ini') -Encoding ascii -Value @(
        'AvdId=NightClerkVisit','avd.ini.displayname=Temporary Night Clerk visit','abi.type=x86_64',
        'hw.cpu.arch=x86_64','hw.cpu.ncore=2','hw.ramSize=2048','hw.lcd.width=720','hw.lcd.height=1280',
        'hw.lcd.density=320','hw.keyboard=no','hw.mainKeys=no','hw.gps=no','hw.sdCard=no',
        'hw.camera.back=none','hw.camera.front=none','hw.audioInput=no','hw.audioOutput=no',
        'hw.sensors.orientation=yes','disk.dataPartition.size=4G',"image.sysdir.1=$image",
        'tag.id=google_apis_playstore','tag.display=Google Play','PlayStore.enabled=true','fastboot.forceColdBoot=yes','showDeviceFrame=no')
    & $adb -P $serverPort --one-device NightClerkVisitNoUSB start-server
    if ($LASTEXITCODE -ne 0) {throw 'Private ADB server could not start.'}
    $startedAdb=$true
    $guest=Start-Process -FilePath $emulator -WorkingDirectory $stage -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $stage 'emulator.stderr') -RedirectStandardOutput (Join-Path $stage 'emulator.stdout') -ArgumentList @(
        '-avd','NightClerkVisit','-port',"$consolePort",'-no-window','-no-audio','-no-snapshot','-no-boot-anim',
        '-gpu','swiftshader_indirect','-cores','2','-memory','2048','-feature','-Wifi','-net-socket','listen=127.0.0.1:8349','-no-metrics')
    $deadline=[DateTime]::UtcNow.AddMinutes(5)
    do {
        if ($guest.HasExited) {throw "Temporary guest exited before boot. Exit $($guest.ExitCode)."}
        $boot=& $adb -P $serverPort -s $serial shell getprop sys.boot_completed 2>$null
        if("$boot".Trim() -eq '1'){break}
        Start-Sleep -Seconds 2
    } while ([DateTime]::UtcNow -lt $deadline)
    if ("$boot".Trim() -ne '1') {throw 'Temporary Android guest did not finish boot within five minutes.'}
    $name=& $adb -P $serverPort -s $serial shell getprop ro.boot.qemu.avd_name
    if ("$name".Trim() -ne 'NightClerkVisit') {throw 'The registered guest is outside this visit.'}
    & $adb -P $serverPort -s $serial shell cmd connectivity airplane-mode enable
    & $adb -P $serverPort -s $serial shell svc wifi disable
    & $adb -P $serverPort -s $serial shell svc data disable
    & node (Join-Path $PSScriptRoot 'android-visit.mjs') $stage $adb $serverPort $serial $debugPort $Mode
    if ($LASTEXITCODE -ne 0) {throw 'The mobile Chrome visit did not complete.'}
} finally {
    if ($guest -and -not $guest.HasExited) {
        $name=& $adb -P $serverPort -s $serial shell getprop ro.boot.qemu.avd_name 2>$null
        if ("$name".Trim() -eq 'NightClerkVisit') {& $adb -P $serverPort -s $serial emu kill 2>$null | Out-Null}
        if (-not $guest.WaitForExit(10000)) { $guest.Kill($true);$guest.WaitForExit() }
    }
    if ($guest) {$guest.Dispose()}
    if ($startedAdb) {& $adb -P $serverPort kill-server}
    foreach($pair in $prior.GetEnumerator()){[Environment]::SetEnvironmentVariable($pair.Key,$pair.Value,'Process')}
    $resolved=(Resolve-Path -LiteralPath $stage).Path
    $valid=([IO.Path]::GetDirectoryName($resolved) -eq $tempPath.TrimEnd('\')) -and ([IO.Path]::GetFileName($resolved) -match '^night-clerk-android-[a-f0-9]{32}$') -and ((Get-Content -LiteralPath $marker -Raw).Trim() -eq 'Night Clerk optional Android visit')
    if (-not $valid) {throw 'Temporary workspace identity check failed at cleanup.'}
    for($try=0;$try -lt 16;$try++) {
        try {Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction Stop;break}
        catch {if ($try -eq 15) {throw};Start-Sleep -Seconds 2}
    }
}
