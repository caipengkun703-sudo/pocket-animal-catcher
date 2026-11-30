# 凭据及交付内容检查

本版扫描器逐文件读取本地交付输入和三套构建产物，检查本次验收实际使用的三份独立 PostgreSQL 凭据。比对包括原文字节、UTF-16 和 Base64 表示。它还检查私有 .env、密钥容器、数据库归档、带明文密码的连接串及典型令牌格式。代码、文档与报告的规则匹配限于相对于 V0.23.8 的变化；所有交付成员均检查路径及已知凭据。扫描报告只给出匹配类型和相对路径。[实际检查结果](credential-scan.json)

Git 忽略规则用实际 Git 匹配器验证，Docker 的构建上下文在最后一次放行规则之后显式排除环境文件、私钥及数据库备份。后端入参测试中的一个单字符无效密码只在其指定文件及字段上豁免。SQL 引导脚本中的 psql 变量引用受单独语法检查。[独立负向控制结果](sensitive-self-test.json)

在工程根目录使用 Python 3.11+ 运行以下命令。外部私有 JSON 需提供 pg、owner、app 三个独立值，也可用外部 dotenv 提供对应的 POSTGRES_PASSWORD、MIGRATION_DB_PASSWORD、APP_DB_PASSWORD。路径应位于仓库之外，检查程序不会把这些值输出到终端或报告。

```powershell
python -B scripts/v0240/check-sensitive.py --scope index --secret-file $privateCredentialFile --report docs/v0240/credential-scan.json
python -B scripts/v0240/check-sensitive.py --scope head --secret-file $privateCredentialFile --archive $deliveryZip
```

index 模式读取暂存的真实 Git blob；head 模式还核对交付 ZIP 的基线和提交信息。两者检查当前发布分支在 V0.23.8 之后各提交涉及的内容。建议在提交前执行第一条，打包后执行第二条，并把第二次报告保存在 ZIP 旁边。返回码 0 代表检查通过，1 代表有发现，2 代表检查未完成。此检查的覆盖范围为提供的凭据与所列模式；新增提供方或变更密码后的验收需要提供对应的新参考值。

另可重复传入本机与 Compose 的独立凭据文件。浏览器验收账号使用外部 JSON 中 admin.password 与 viewer.password 两个字段。实际发布检查覆盖六份数据库凭据和两份 Compose 验收账号密码，报告只记录数量及发现。
