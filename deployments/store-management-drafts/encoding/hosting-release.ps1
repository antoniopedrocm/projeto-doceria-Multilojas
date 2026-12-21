# Manual, incremental Firebase Hosting release.
param([ValidateSet('Stage','Publish','Rollback')][string]$Mode,[string]$Candidate)
$ErrorActionPreference='Stop'
$site='ana-guimaraes'
$root='https://firebasehosting.googleapis.com/v1beta1'
$plan=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'hosting-plan.json') -Raw|ConvertFrom-Json -AsHashtable
$base=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'hosting-baseline.json') -Raw|ConvertFrom-Json -AsHashtable
$anchor='sites/ana-guimaraes/versions/1cdeab0c8127a9a6'
$release='sites/ana-guimaraes/channels/live/releases/1797815785563000'
$versionRegex='^sites/ana-guimaraes/versions/[a-f0-9]{16}$'
$old=@{}
foreach($row in $base.files){$old[$row.path]=$row.hash}
if($plan.baseVersion -ne $anchor -or $plan.baseRelease -ne $release -or $old.Count -ne 54 -or $plan.files.Count -ne 57){throw 'Anchors diverge'}
function SameMap($x,$y) {
    if($x.Count -ne $y.Count){throw 'Map count differs'}
    foreach($name in $x.Keys){if($x[$name] -ne $y[$name]){throw "Map mismatch $name"}}
}
function SameTree($x,$y) {
    if($x -is [System.Collections.IDictionary]){
        if($y -isnot [System.Collections.IDictionary] -or $x.Count -ne $y.Count){throw 'Config map differs'}
        foreach($key in $x.Keys){if(-not $y.ContainsKey($key)){throw 'Config key missing'};SameTree $x[$key] $y[$key]}
    }elseif($x -is [System.Collections.IList]){
        if($y -isnot [System.Collections.IList] -or $x.Count -ne $y.Count){throw 'Config array differs'}
        for($i=0;$i -lt $x.Count;$i++){SameTree $x[$i] $y[$i]}
    }elseif((ConvertTo-Json -InputObject $x -Compress) -ne (ConvertTo-Json -InputObject $y -Compress)){throw 'Config value differs'}
}
SameTree $base.version.config $plan.config
foreach($key in $old.Keys){if($key -notin @('/index.html','/asset-manifest.json') -and $old[$key] -ne $plan.files[$key]){throw "Unrelated path changed $key"}}
$upload=@{}
foreach($key in $plan.deltas.Keys){
    $meta=$plan.deltas[$key]
    if($meta.after -notmatch '^[a-f0-9]{64}$' -or $meta.after -ne $plan.files[$key]){throw 'Invalid delta'}
    $file=Join-Path $PSScriptRoot ('hosting-upload/'+$meta.after+'.gz')
    if((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $meta.after){throw "Artifact drift $key"}
    $upload[$meta.after]=$file
}
$token=gcloud auth print-access-token --quiet
if($LASTEXITCODE -ne 0 -or -not $token){throw 'CLI authentication unavailable'}
$headers=@{Authorization="Bearer $token";'x-goog-user-project'='ana-guimaraes'}
Remove-Variable token
function Request($method,$relative,$body=$null) {
    $options=@{Method=$method;Uri="$root/$relative";Headers=$headers;MaximumRedirection=0;MaximumRetryCount=0;TimeoutSec=45;SkipHttpErrorCheck=$true}
    if($null -ne $body){$options.ContentType='application/json';$options.Body=ConvertTo-Json -InputObject $body -Depth 40 -Compress}
    $res=Invoke-WebRequest @options
    if($res.StatusCode -lt 200 -or $res.StatusCode -ge 300){throw "Firebase Hosting $method $relative HTTP $($res.StatusCode)"}
    if($res.Content){return ($res.Content|ConvertFrom-Json -AsHashtable)}
    return @{}
}
function ReadLive { (Request GET "sites/$site/channels/live").release }
function VerifyVersion($version,$map) {
    if($version -notmatch $versionRegex){throw 'Unexpected version'}
    $v=Request GET $version
    if($v.status -ne 'FINALIZED'){throw 'Hosting version not finalized'}
    SameTree $plan.config $v.config
    $list=Request GET "$version/files?pageSize=100"
    if($list.nextPageToken){throw 'Unexpected Hosting pagination'}
    $remote=@{}
    foreach($row in $list.files){if($row.status -ne 'ACTIVE'){throw 'Incomplete file'};$remote[$row.path]=$row.hash}
    SameMap $map $remote
}
function RequireAnchor {
    $live=ReadLive
    if($live.name -ne $release -or $live.version.name -ne $anchor){throw 'Concurrent Hosting release'}
    VerifyVersion $anchor $old
}
if($Mode -eq 'Rollback') {
    $live=ReadLive
    if($live.version.name -ne $Candidate){throw 'Rollback target no longer live'}
    VerifyVersion $anchor $old
    Request POST "sites/$site/releases?versionName=$anchor" @{message='Rollback CRM historico operacional para versao finalizada anterior'}|Out-Null
    if((ReadLive).version.name -ne $anchor){throw 'Rollback not confirmed'}
    Write-Output "Rollback confirmed $anchor"
    return
}
RequireAnchor
if($Mode -eq 'Stage'){
    $v=Request POST "sites/$site/versions" @{config=$plan.config}
    $Candidate=$v.name
    if($Candidate -notmatch $versionRegex -or $Candidate -eq $anchor){throw 'Invalid candidate'}
    $created=Join-Path $PSScriptRoot 'hosting-created.json'
    @{version=$Candidate}|ConvertTo-Json|Set-Content -LiteralPath $created -Encoding utf8NoBOM
    Write-Output "Created $Candidate"
    $pop=Request POST ($Candidate+':populateFiles') @{files=$plan.files}
    $want=@($pop.uploadRequiredHashes|Where-Object{$_})
    if($want.Count -gt 0 -and $pop.uploadUrl -ne "https://upload-firebasehosting.googleapis.com/upload/$Candidate/files"){throw 'Unexpected upload endpoint'}
    foreach($hash in $want){
        if(-not $upload.ContainsKey($hash)){throw 'Unchanged live content unexpectedly needs upload'}
        $res=Invoke-WebRequest -Uri "$($pop.uploadUrl)/$hash" -Method Post -Headers @{Authorization=$headers.Authorization} -ContentType 'application/octet-stream' -InFile $upload[$hash] -SkipHttpErrorCheck -MaximumRetryCount 0 -MaximumRedirection 0 -TimeoutSec 60
        if($res.StatusCode -lt 200 -or $res.StatusCode -ge 300){throw "Upload HTTP $($res.StatusCode)"}
    }
    $v=Request PATCH ($Candidate+'?updateMask=status') @{status='FINALIZED'}
    if($v.status -ne 'FINALIZED'){throw 'Finalize not confirmed'}
    VerifyVersion $Candidate $plan.files
    RequireAnchor
    @{candidate=$Candidate;paths=$plan.files.Count;base=$anchor}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $PSScriptRoot 'hosting-staged.json') -Encoding utf8NoBOM
    Write-Output "Finalized inactive $Candidate"
    return
}
$staged=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'hosting-staged.json') -Raw|ConvertFrom-Json
if($Candidate -ne $staged.candidate){throw 'Candidate not verified'}
VerifyVersion $Candidate $plan.files
RequireAnchor
$ack=Request POST "sites/$site/releases?versionName=$Candidate" @{message='CRM: corrigir codificacao do gerenciamento de lojas'}
$live=ReadLive
if($live.version.name -ne $Candidate -or $live.name.Split('/')[-1] -ne $ack.name.Split('/')[-1]){throw 'Release not confirmed'}
VerifyVersion $Candidate $plan.files
@{version=$Candidate;release=$live.name;rollback=$anchor;pathCount=$plan.files.Count}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $PSScriptRoot 'hosting-live.json') -Encoding utf8NoBOM
Write-Output "LIVE $Candidate"

