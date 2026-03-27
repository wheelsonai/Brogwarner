' close-workbook.vbs
' Closes a specific workbook in a running Excel instance (saves first).
' Usage: cscript //nologo close-workbook.vbs "Master_output.xlsx"

On Error Resume Next
Set xl = GetObject(, "Excel.Application")
If Err.Number <> 0 Then
    ' Excel is not running — nothing to close
    WScript.Echo "NOTRUNNING"
    WScript.Quit 0
End If
On Error GoTo 0

targetName = WScript.Arguments(0)
found = False

For Each wb In xl.Workbooks
    If LCase(wb.Name) = LCase(targetName) Then
        On Error Resume Next
        wb.Save
        wb.Close False
        On Error GoTo 0
        found = True
        Exit For
    End If
Next

If found Then
    WScript.Echo "CLOSED"
Else
    WScript.Echo "NOTFOUND"
End If
