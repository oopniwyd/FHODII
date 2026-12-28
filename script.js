cartDrawer.inert = true;

function openCart() {
  cartDrawer.inert = false;
  cartDrawer.classList.add("open");
  cartBackdrop.classList.add("visible");
  cartTrigger.setAttribute("aria-expanded", "true");
  closeCartButton.focus();
}

function closeCart() {
  cartDrawer.classList.remove("open");
  cartBackdrop.classList.remove("visible");
  cartDrawer.inert = true;
  cartTrigger.setAttribute("aria-expanded", "false");
  cartTrigger.focus();
}

document.addEventListener("keydown", (event) => {
  if (!cartDrawer.classList.contains("open")) return;

  if (event.key === "Escape") {
    closeCart();
    return;
  }

  if (event.key !== "Tab") return;

  const focusable = [...cartDrawer.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((element) => element.getClientRects().length > 0);

  if (focusable.length === 0) {
    event.preventDefault();
    cartDrawer.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (event.shiftKey && (document.activeElement === first || !cartDrawer.contains(document.activeElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !cartDrawer.contains(document.activeElement))) {
    event.preventDefault();
    first.focus();
  }
});
