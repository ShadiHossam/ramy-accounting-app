import * as XLSX from 'xlsx'

export type ExcelSheet = {
  name: string
  data: (string | number | null)[][]
}

export async function exportToPdf(elementId: string, filename: string) {
  const element = document.getElementById(elementId)
  if (!element) return

  const html2canvas = (await import('html2canvas-pro')).default
  const { jsPDF } = await import('jspdf')

  // Wide tables scroll sideways on screen; in the PDF copy they're laid out at full width instead,
  // otherwise the months scrolled out of view would be cut off.
  const scrollers = Array.from(element.querySelectorAll<HTMLElement>('.overflow-x-auto'))
  const extraWidth = Math.max(0, ...scrollers.map(s => s.scrollWidth - s.clientWidth))

  const canvas = await html2canvas(element, {
    windowWidth: document.documentElement.clientWidth + extraWidth,
    onclone: (_doc, clone) => {
      if (extraWidth === 0) return
      clone.style.width = `${element.offsetWidth + extraWidth}px`
      clone.querySelectorAll<HTMLElement>('.overflow-x-auto').forEach(s => { s.style.overflow = 'visible' })
      clone.querySelectorAll<HTMLElement>('.sticky').forEach(s => { s.style.position = 'static' })
    },
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
  })

  const pdf = new jsPDF({ orientation: extraWidth > 0 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' })

  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 10
  const contentWidth = pageWidth - margin * 2
  const imgHeight = (canvas.height * contentWidth) / canvas.width

  let remaining = imgHeight
  let pageIndex = 0

  while (remaining > 0) {
    const sliceHeight = Math.min(remaining, pageHeight - margin * 2)
    const sourceY = (imgHeight - remaining) * (canvas.height / imgHeight)
    const sourceH = sliceHeight * (canvas.height / imgHeight)

    const sliceCanvas = document.createElement('canvas')
    sliceCanvas.width = canvas.width
    sliceCanvas.height = sourceH
    const ctx = sliceCanvas.getContext('2d')!
    ctx.drawImage(canvas, 0, sourceY, canvas.width, sourceH, 0, 0, canvas.width, sourceH)

    if (pageIndex > 0) pdf.addPage()
    pdf.addImage(sliceCanvas.toDataURL('image/png'), 'PNG', margin, margin, contentWidth, sliceHeight)

    remaining -= sliceHeight
    pageIndex++
  }

  pdf.save(`${filename}.pdf`)
}

export function exportToExcel(sheets: ExcelSheet[], filename: string) {
  const wb = XLSX.utils.book_new()
  for (const sheet of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.data)
    // RTL direction
    ws['!dir'] = 'rtl'
    XLSX.utils.book_append_sheet(wb, ws, sheet.name)
  }
  XLSX.writeFile(wb, `${filename}.xlsx`)
}
