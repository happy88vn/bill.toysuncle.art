' Chay an may nha doc bill (Task Scheduler goi). Doi den khi node thoat de tac vu hien "Running".
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = root
cmd = """C:\Program Files\nodejs\node.exe"" """ & root & "\node_modules\tsx\dist\cli.mjs"" scripts\bot-may-nha.ts"
WScript.Quit sh.Run(cmd, 0, True)
