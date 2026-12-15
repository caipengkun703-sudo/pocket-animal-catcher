param([string]$Out='D:/AnimalCatcher/v120-stage4.3-final/reports/platform.json')
$ErrorActionPreference='Stop'
$pages=@('https://developers.weixin.qq.com/minigame/dev/guide/base-ability/subPackage/useSubPackage.html','https://developers.weixin.qq.com/minigame/dev/api/base/subpackage/wx.loadSubpackage.html')
$result=foreach($page in $pages){
  $doc=Invoke-WebRequest -Uri $page -UseBasicParsing -TimeoutSec 15
  $bytes=$doc.RawContentStream.ToArray()
  $body=([Text.Encoding]::UTF8.GetString($bytes) -replace '<[^>]+>', ' ' -replace '\s+', ' ')
  $checksum=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-','').ToLowerInvariant()
  $row=[ordered]@{url=$page;checked=(Get-Date -Format o);http=[int]$doc.StatusCode;sha256=$checksum}
  if($page -eq $pages[0]){
    if($body -notmatch '目前小游戏分包大小有以下限制.{0,64}?不超过\s*30M\s*主包不超过\s*4M\s*单个普通分包不限制大小\s*单个独立分包不超过\s*4M'){throw 'Review platform limits again'}
    $row.limits=@{combinedM=30;mainM=4;ordinaryIndividualM=$null;independentM=4}
  }else{
    if($body -notmatch 'wx.loadSubpackage' -or $body -notmatch '分包'){throw 'Review wx.loadSubpackage API again'}
    $row.verified='wx.loadSubpackage'
  }
  $row
}
[IO.File]::WriteAllText($Out,($result|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
$result|ConvertTo-Json -Depth 5
