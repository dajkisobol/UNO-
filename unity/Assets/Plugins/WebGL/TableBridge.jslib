mergeInto(LibraryManager.library, {
  NotifyTableReady: function () {
    window.dispatchEvent(new Event("uno:unity-ready"));
  },
  SendTableAction: function (pointer) {
    if (typeof window.unoUnityAction === "function") {
      window.unoUnityAction(UTF8ToString(pointer));
    }
  }
});
