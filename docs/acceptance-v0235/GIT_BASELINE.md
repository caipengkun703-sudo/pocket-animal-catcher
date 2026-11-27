# Git基线与交付方式

从本地V0.23.4正式仓库执行完整git clone --no-hardlinks，未git init、未覆盖原历史、未改旧目录。基线为1a5f6db21a49cc7156b5ac5d21eee348ecf5f8b5，父提交71b7206825026324e6b54b64214649b4b6c3d354，再前为05e8068ea5140c6ce620912e8cb741d2cbf674d6。

本次提交为上述正式基线的直接后继。提交哈希、完整log、diff清单与可恢复bundle在提交后写入git-history/，不纳入自身源提交以避免自引用。最终ZIP同目录校验报告记录源提交和压缩包SHA。

仓库core.autocrlf=false，.gitattributes指定全部文件-text，防止Windows/Linux checkout自动改受保护文件字节。原V0.23.4-final.zip保持不变。

首次提交因新克隆未设置作者身份被Git拒绝，未产生提交。随后沿用上一正式提交的Codex <codex@local.invalid>身份，仅在本仓库设置user.name/user.email，未改全局配置。
