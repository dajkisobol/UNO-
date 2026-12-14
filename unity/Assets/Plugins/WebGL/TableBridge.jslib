mergeInto(LibraryManager.library, {
  SendTableAction: function (pointer) {
    if (typeof window.unoUnityAction === "function") {
      window.unoUnityAction(UTF8ToString(pointer));
    }
  }
});
