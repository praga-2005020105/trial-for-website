(function () {
  try {
    var t = localStorage.getItem("mseTheme");
    if (t !== "light") {
      document.documentElement.setAttribute("data-theme", "dark");
    }
  } catch (e) {}
})();
