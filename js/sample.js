/** 虚构示例。公司、地址和编码只为演示，不构成归类或交易建议。 */

export const HEADER_FIELDS = [
  'seller',
  'sellerEn',
  'buyer',
  'buyerEn',
  'invoiceNo',
  'contractNo',
  'date',
  'portOfLoading',
  'portOfDischarge',
  'marks',
  'incoterm',
  'currency',
  'totalPackages',
  'totalGross',
  'totalGrossUnit',
  'totalNet',
  'totalNetUnit',
  'totalCbm',
  'totalAmount',
];

export function blankHeader() {
  return {
    seller: '',
    sellerEn: '',
    buyer: '',
    buyerEn: '',
    invoiceNo: '',
    contractNo: '',
    date: '',
    portOfLoading: '',
    portOfDischarge: '',
    marks: '',
    incoterm: '',
    currency: 'USD',
    totalPackages: '',
    totalGross: '',
    totalGrossUnit: 'kg',
    totalNet: '',
    totalNetUnit: 'kg',
    totalCbm: '',
    totalAmount: '',
  };
}

export function blankPackingRow() {
  return {
    description: '',
    descriptionEn: '',
    hsCode: '',
    quantity: '',
    unit: '',
    packages: '',
    cartonNos: '',
    grossWeight: '',
    grossUnit: '',
    netWeight: '',
    netUnit: '',
    measurement: '',
  };
}

export function blankInvoiceRow() {
  return {
    description: '',
    descriptionEn: '',
    hsCode: '',
    quantity: '',
    unit: '',
    unitPrice: '',
    amount: '',
  };
}

function demoHeader(extra = {}) {
  return {
    ...blankHeader(),
    seller: '星澜日用品有限公司\n浙江省杭州市余杭区示例路 88 号',
    sellerEn: 'Xinglan Housewares Co., Ltd.\n88 Example Road, Yuhang, Hangzhou',
    buyer: '青屿文具社',
    buyerEn: 'Qingyu Stationery Co-op\n500 Example Street, Portland',
    invoiceNo: 'XL-DEMO-2026-014',
    contractNo: 'XL-QY-2026-014',
    date: '2026-04-18',
    portOfLoading: '宁波 Ningbo',
    portOfDischarge: '洛杉矶 Los Angeles',
    marks: 'QY\nLOS ANGELES\nC/NO. 1-35',
    incoterm: 'FOB Ningbo',
    currency: 'USD',
    ...extra,
  };
}

export function sampleShipment() {
  return {
    header: demoHeader({
      totalPackages: '35',
      totalGross: '69.1',
      totalGrossUnit: 'kg',
      totalNet: '60.2',
      totalNetUnit: 'kg',
      totalCbm: '1.69',
      totalAmount: '1110',
    }),
    packing: [
      {
        description: '不锈钢真空杯 480ml',
        descriptionEn: 'Stainless vacuum tumbler 480ml',
        hsCode: '9617.00',
        quantity: '240',
        unit: 'pcs',
        packages: '20',
        cartonNos: '1-20',
        grossWeight: '28.6',
        grossUnit: 'kg',
        netWeight: '24',
        netUnit: 'kg',
        measurement: '0.86',
      },
      {
        description: '棉帆布手提袋',
        descriptionEn: 'Cotton canvas tote',
        hsCode: '4202.92',
        quantity: '120',
        unit: 'pcs',
        packages: '10',
        cartonNos: '21-30',
        grossWeight: '18',
        grossUnit: 'kg',
        netWeight: '16.2',
        netUnit: 'kg',
        measurement: '0.52',
      },
      {
        description: '陶瓷马克杯',
        descriptionEn: 'Ceramic mug',
        hsCode: '6912.00',
        quantity: '60',
        unit: 'pcs',
        packages: '5',
        cartonNos: '31-35',
        grossWeight: '22.5',
        grossUnit: 'kg',
        netWeight: '20',
        netUnit: 'kg',
        measurement: '0.31',
      },
    ],
    invoice: [
      {
        description: '不锈钢真空杯 480ml',
        descriptionEn: 'Stainless vacuum tumbler 480ml',
        hsCode: '9617.00',
        quantity: '240',
        unit: 'pcs',
        unitPrice: '3.20',
        amount: '768.00',
      },
      {
        description: '棉帆布手提袋',
        descriptionEn: 'Cotton canvas tote',
        hsCode: '4202.92',
        quantity: '120',
        unit: 'pcs',
        unitPrice: '2.10',
        amount: '252.00',
      },
      {
        description: '陶瓷马克杯',
        descriptionEn: 'Ceramic mug',
        hsCode: '6912.00',
        quantity: '60',
        unit: 'pcs',
        unitPrice: '1.50',
        amount: '90.00',
      },
    ],
  };
}

export function sampleWithErrors() {
  return {
    header: demoHeader({
      totalPackages: '35',
      marks: 'QY\nLOS ANGELES\nC/NO. 1-25',
    }),
    packing: [
      {
        description: '不锈钢真空杯 480ml',
        descriptionEn: 'Stainless vacuum tumbler 480ml',
        hsCode: '9617.00',
        quantity: '240',
        unit: 'pcs',
        packages: '18',
        cartonNos: '1-20',
        grossWeight: '20',
        grossUnit: 'kg',
        netWeight: '28',
        netUnit: 'kg',
        measurement: '0.86',
      },
      {
        description: '棉帆布手提袋',
        descriptionEn: 'Cotton canvas tote',
        hsCode: '4202.92',
        quantity: '120',
        unit: 'pcs',
        packages: '10',
        cartonNos: '15-24',
        grossWeight: '18',
        grossUnit: 'kg',
        netWeight: '16.2',
        netUnit: 'kg',
        measurement: '0.52',
      },
      {
        description: '',
        descriptionEn: '',
        hsCode: '',
        quantity: '10',
        unit: 'pcs',
        packages: '1',
        cartonNos: '25',
        grossWeight: '',
        grossUnit: '',
        netWeight: '',
        netUnit: '',
        measurement: '',
      },
    ],
    invoice: [
      {
        description: '不锈钢真空杯 480ml',
        descriptionEn: 'Stainless vacuum tumbler 480ml',
        hsCode: '9617.00',
        quantity: '200',
        unit: 'pcs',
        unitPrice: '3.20',
        amount: '640.00',
      },
      {
        description: '陶瓷马克杯',
        descriptionEn: 'Ceramic mug',
        hsCode: '6912.00',
        quantity: '60',
        unit: 'pcs',
        unitPrice: '1.50',
        amount: '100.00',
      },
    ],
  };
}
