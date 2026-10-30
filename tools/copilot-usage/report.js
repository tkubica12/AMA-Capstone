(() => {
  "use strict";

  function initialize() {
    const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
    document.querySelectorAll(".chart").forEach(figure => {
      const svg = figure.querySelector("svg");
      if (!svg) return;
      const series = [...svg.querySelectorAll(".chart-series")];
      const points = series.map(group => [...group.querySelectorAll(".chart-point")]);
      if (!points[0]?.length) return;
      const buttons = [...figure.querySelectorAll(".chart-legend button")];
      const tooltip = document.createElement("div");
      tooltip.className = "chart-tooltip";
      tooltip.setAttribute("role", "status");
      tooltip.hidden = true;
      figure.append(tooltip);
      const crosshair = document.createElementNS("http://www.w3.org/2000/svg", "line");
      crosshair.classList.add("chart-crosshair");
      crosshair.setAttribute("y1", "25");
      crosshair.setAttribute("y2", "215");
      crosshair.setAttribute("hidden", "");
      svg.append(crosshair);
      figure.dataset.interactive = "";
      svg.setAttribute("tabindex", "0");
      svg.setAttribute("aria-label", `${svg.getAttribute("aria-label")}. Use Left and Right arrows for weekly values; Escape to clear.`);
      let pinned = null;
      let index = points[0].length - 1;

      function highlight(active) {
        series.forEach((group, i) => {
          group.classList.toggle("is-muted", active !== null && active !== i);
          group.classList.toggle("is-highlighted", active === i);
        });
        buttons.forEach((button, i) => button.classList.toggle("is-muted", active !== null && active !== i));
      }

      function hide() {
        tooltip.hidden = true;
        crosshair.setAttribute("hidden", "");
        points.flat().forEach(point => point.classList.remove("is-current"));
        highlight(pinned);
      }

      function coordinates(point) {
        return point.tagName === "circle"
          ? [Number(point.getAttribute("cx")), Number(point.getAttribute("cy"))]
          : [Number(point.getAttribute("x")) + Number(point.getAttribute("width")) / 2,
            Number(point.getAttribute("y"))];
      }

      function show(next, active, clientX, clientY) {
        index = next;
        highlight(active);
        tooltip.replaceChildren();
        const heading = document.createElement("strong");
        heading.textContent = points[0][index].dataset.label;
        tooltip.append(heading);
        series.forEach((group, i) => {
          const point = points[i][index];
          points[i].forEach(p => p.classList.toggle("is-current", p === point && (active === null || active === i)));
          const row = document.createElement("div");
          row.className = "chart-tooltip-row";
          row.classList.toggle("is-highlighted", active === i);
          const name = document.createElement("span");
          name.textContent = group.dataset.name;
          const value = document.createElement("b");
          value.textContent = format.format(Number(point.dataset.value));
          row.append(name, value);
          tooltip.append(row);
        });
        const unit = document.createElement("small");
        unit.textContent = figure.dataset.unit;
        tooltip.append(unit);
        const [x, y] = coordinates(points[active ?? 0][index]);
        crosshair.setAttribute("x1", x);
        crosshair.setAttribute("x2", x);
        crosshair.removeAttribute("hidden");
        tooltip.hidden = false;
        if (clientX === undefined) {
          const anchor = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
          clientX = anchor.x;
          clientY = anchor.y;
        }
        const bounds = tooltip.getBoundingClientRect();
        tooltip.style.left = `${Math.max(12, Math.min(clientX + 16, innerWidth - bounds.width - 12))}px`;
        tooltip.style.top = `${Math.max(12, Math.min(clientY + 16, innerHeight - bounds.height - 12))}px`;
      }

      function move(event) {
        const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
        if (local.x < 76 || local.x > 960 || local.y < 15 || local.y > 225) {
          hide();
          return;
        }
        const nearest = points[0].reduce((best, point, i) =>
          Math.abs(coordinates(point)[0] - local.x) < Math.abs(coordinates(points[0][best])[0] - local.x) ? i : best, 0);
        const active = pinned ?? points.reduce((best, row, i) =>
          Math.abs(coordinates(row[nearest])[1] - local.y) < Math.abs(coordinates(points[best][nearest])[1] - local.y) ? i : best, 0);
        show(nearest, active, event.clientX, event.clientY);
      }

      svg.addEventListener("pointermove", move);
      svg.addEventListener("pointerdown", move);
      svg.addEventListener("pointerleave", event => { if (event.pointerType !== "touch") hide(); });
      svg.addEventListener("focus", () => show(index, pinned));
      svg.addEventListener("blur", hide);
      svg.addEventListener("keydown", event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(event.key)) return;
        event.preventDefault();
        if (event.key === "Escape") {
          pinned = null;
          buttons.forEach(button => button.setAttribute("aria-pressed", "false"));
          hide();
          return;
        }
        const next = event.key === "Home" ? 0 : event.key === "End" ? points[0].length - 1
          : Math.max(0, Math.min(points[0].length - 1, index + (event.key === "ArrowRight" ? 1 : -1)));
        show(next, pinned);
      });
      buttons.forEach((button, i) => {
        button.disabled = false;
        button.addEventListener("pointerenter", () => highlight(i));
        button.addEventListener("pointerleave", () => highlight(pinned));
        button.addEventListener("focus", () => highlight(i));
        button.addEventListener("blur", () => highlight(pinned));
        button.addEventListener("click", () => {
          pinned = pinned === i ? null : i;
          buttons.forEach((item, j) => item.setAttribute("aria-pressed", String(j === pinned)));
          highlight(pinned);
        });
      });
      figure.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        pinned = null;
        buttons.forEach(button => button.setAttribute("aria-pressed", "false"));
        hide();
      });
      document.addEventListener("pointerdown", event => { if (!figure.contains(event.target)) hide(); });
      document.addEventListener("scroll", hide, true);
      window.addEventListener("resize", hide);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
})();
