//! Pocket Check canvas charts — timing deviation graphs
//! Code by Twin Lakes Web Co.

export class TimingChart {
  constructor(canvasElement) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext("2d");
  }

  /** Draw deviation graph */
  draw(deviations) {
    const width = this.canvas.width;
    const height = this.canvas.height;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, width, height);

    if (!deviations || deviations.length === 0) return;

    // Background grid
    ctx.strokeStyle = "#e2e2e2";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    const maxDev = 100; // max deviation scale in ms
    const stepX = width / (deviations.length + 1);

    deviations.forEach((d, i) => {
      const x = (i + 1) * stepX;
      // Map deviation (-100 to 100 ms) to canvas Y
      const normalizedDev = Math.max(-1, Math.min(1, d.deviation / maxDev));
      const y = height / 2 - normalizedDev * (height / 2 - 20);

      ctx.fillStyle = d.deviation < 0 ? "#F27A3A" : "#4A9D28";
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, 2 * Math.PI);
      ctx.fill();
    });
  }
}