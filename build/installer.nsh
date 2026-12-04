; تخصيص ملف تنصيب وزن: اختيار اللغة (عربي / تركي)، شاشة ترحيب، فكرة أثناء التنصيب، وشاشة نهاية.
; الملف محفوظ UTF-8 مع BOM حتى يقرأ NSIS العربي صح.
; اللغة اللي بيختارها الزبون بتنكتب بـ wazn-lang.txt جنب البرنامج، والبرنامج بيفتح فيها أول مرة.

!macro customHeader
  LangString WZ_WELCOME_TITLE ${LANG_ARABIC} "أهلاً بك في وزن"
  LangString WZ_WELCOME_TITLE ${LANG_TURKISH} "Wazn'a hoş geldiniz"
  LangString WZ_WELCOME_TEXT ${LANG_ARABIC} "برنامج المحاسبة وإدارة المحلات اللي بيشتغل بدون إنترنت.$\r$\n$\r$\n•  أكتر من 150 نوع نشاط: ميني ماركت، مطاعم، خياطة، موبايلات وكمبيوتر، صيدليات...$\r$\n•  بيع وفواتير ومخزون وحسابات بمكان واحد$\r$\n•  أي عملة، وطباعة حرارية و A4$\r$\n•  بياناتك مشفّرة وبتضل على جهازك$\r$\n$\r$\nإذا كان عندك نسخة قديمة، بيتحدّث البرنامج فوقها وبياناتك بتضل متل ما هي.$\r$\n$\r$\nاكبس «التالي» لنكمّل."
  LangString WZ_WELCOME_TEXT ${LANG_TURKISH} "İnternetsiz çalışan muhasebe ve dükkan yönetimi programı.$\r$\n$\r$\n•  150'den fazla faaliyet türü: market, restoran, terzi, telefon ve bilgisayar, eczane...$\r$\n•  Satış, faturalar, stok ve hesaplar tek yerde$\r$\n•  Her para birimi, termal ve A4 yazdırma$\r$\n•  Verileriniz şifreli ve bilgisayarınızda kalır$\r$\n$\r$\nEski bir sürüm varsa üzerine güncellenir, verileriniz olduğu gibi kalır.$\r$\n$\r$\nDevam etmek için «İleri»ye basın."
  LangString WZ_INST_HEAD ${LANG_ARABIC} "عم ننصّب وزن..."
  LangString WZ_INST_HEAD ${LANG_TURKISH} "Wazn kuruluyor..."
  LangString WZ_INST_SUB ${LANG_ARABIC} "فكرة: وقت إنشاء شركتك اختار «بيانات تجريبية» لتشوف البرنامج شغّال من أول دقيقة."
  LangString WZ_INST_SUB ${LANG_TURKISH} "İpucu: şirketinizi oluştururken «deneme verileri»ni seçin, programı ilk dakikadan çalışırken görün."
  LangString WZ_DONE_HEAD ${LANG_ARABIC} "خلص التنصيب"
  LangString WZ_DONE_HEAD ${LANG_TURKISH} "Kurulum tamamlandı"
  LangString WZ_DONE_SUB ${LANG_ARABIC} "وزن صار جاهز على جهازك."
  LangString WZ_DONE_SUB ${LANG_TURKISH} "Wazn bilgisayarınızda hazır."
  LangString WZ_RUN ${LANG_ARABIC} "شغّل وزن الآن"
  LangString WZ_RUN ${LANG_TURKISH} "Wazn'ı şimdi çalıştır"
  LangString WZ_FIN_TITLE ${LANG_ARABIC} "وزن جاهز!"
  LangString WZ_FIN_TITLE ${LANG_TURKISH} "Wazn hazır!"
  LangString WZ_FIN_TEXT ${LANG_ARABIC} "خلص التنصيب بنجاح.$\r$\n$\r$\nالخطوة الجاية:$\r$\n1.  أول ما يفتح البرنامج بيطلعلك «بصمة الجهاز».$\r$\n2.  ابعتها للبائع أو للوكيل تبعك، أو جرّب البرنامج ببلاش.$\r$\n3.  حط كود التفعيل اللي بيوصلك، واختار نوع شغلك.$\r$\n$\r$\nحساباتك صارت بوزن."
  LangString WZ_FIN_TEXT ${LANG_TURKISH} "Kurulum başarıyla tamamlandı.$\r$\n$\r$\nSonraki adım:$\r$\n1.  Program açılınca «cihaz parmak izi» görünür.$\r$\n2.  Satıcınıza veya bayinize gönderin ya da programı ücretsiz deneyin.$\r$\n3.  Gelen etkinleştirme kodunu girin ve iş türünüzü seçin.$\r$\n$\r$\nHesaplarınız artık Wazn'da."
  LangString WZ_LINK ${LANG_ARABIC} "موقع وزن: شروحات وفيديوهات"
  LangString WZ_LINK ${LANG_TURKISH} "Wazn web sitesi"
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "$(WZ_WELCOME_TITLE)"
  !define MUI_WELCOMEPAGE_TEXT "$(WZ_WELCOME_TEXT)"
  !insertmacro MUI_PAGE_WELCOME
!macroend

; هالماكرو بيجي قبل صفحة التنصيب مباشرة، فبنستغله لنحط عنوانها
!macro customPageAfterChangeDir
  !define MUI_PAGE_HEADER_TEXT "$(WZ_INST_HEAD)"
  !define MUI_PAGE_HEADER_SUBTEXT "$(WZ_INST_SUB)"
  !define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "$(WZ_DONE_HEAD)"
  !define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "$(WZ_DONE_SUB)"
!macroend

; لغة التنصيب ← لغة البرنامج أول مرة (بعدها الزبون بيغيّرها من الإعدادات)
!macro customInstall
  ${If} $LANGUAGE == ${LANG_TURKISH}
    FileOpen $0 "$INSTDIR\wazn-lang.txt" w
    FileWrite $0 "tr"
    FileClose $0
  ${Else}
    FileOpen $0 "$INSTDIR\wazn-lang.txt" w
    FileWrite $0 "ar"
    FileClose $0
  ${EndIf}
!macroend

!macro customFinishPage
  !ifndef HIDE_RUN_AFTER_FINISH
    Function StartApp
      ${if} ${isUpdated}
        StrCpy $1 "--updated"
      ${else}
        StrCpy $1 ""
      ${endif}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    FunctionEnd

    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
    !define MUI_FINISHPAGE_RUN_TEXT "$(WZ_RUN)"
  !endif
  !define MUI_FINISHPAGE_TITLE "$(WZ_FIN_TITLE)"
  !define MUI_FINISHPAGE_TEXT "$(WZ_FIN_TEXT)"
  !define MUI_FINISHPAGE_LINK "$(WZ_LINK)"
  !define MUI_FINISHPAGE_LINK_LOCATION "https://waznsy.com/"
  !insertmacro MUI_PAGE_FINISH
!macroend
