; Hooks for the NSIS installer.
;
; The app stages kohako-hook.exe into %LOCALAPPDATA%\Kohako\bin at launch, so the
; installer never recorded it and the default uninstaller leaves it behind. The
; inbox and the log live in the same place and are ours too.
;
; Claude Code's own settings.json is deliberately NOT touched here: it belongs to
; the user, it may contain hooks from other tools, and rewriting somebody's
; config from an uninstaller with no diff and no consent is exactly what the rest
; of this app goes out of its way not to do. A relay that is gone exits 0 without
; printing anything, so a leftover entry costs nothing beyond a dead path.

!macro NSIS_HOOK_PREUNINSTALL
  RMDir /r "$LOCALAPPDATA\Kohako\bin"
  RMDir /r "$LOCALAPPDATA\Kohako\inbox"
  Delete "$LOCALAPPDATA\Kohako\kohako.log"
  ; An update runs this uninstaller with /UPDATE: the shortcuts stay, as Tauri's do.
  ${If} $UpdateMode <> 1
    Delete "$SMPROGRAMS\Maru.lnk"
    Delete "$DESKTOP\Maru.lnk"
  ${EndIf}
!macroend

; The app is Maru, but productName stays "Kohako": the install folder, the
; uninstall key and the updater's asset names depend on it. So the shortcuts
; Tauri makes as Kohako.lnk become Maru.lnk, and Apps & features says Maru. An
; update recreates no shortcut, so this runs again harmlessly.
!macro MARU_RENAME_LNK DIR
  ${If} ${FileExists} "${DIR}\${PRODUCTNAME}.lnk"
    Delete "${DIR}\Maru.lnk"
    Rename "${DIR}\${PRODUCTNAME}.lnk" "${DIR}\Maru.lnk"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro MARU_RENAME_LNK "$SMPROGRAMS\$AppStartMenuFolder"
  !insertmacro MARU_RENAME_LNK "$SMPROGRAMS"
  !insertmacro MARU_RENAME_LNK "$DESKTOP"
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "Maru"
!macroend
