export type Customer = {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  createdAt: string;
};

export type Vehicle = {
  id: number;
  customerId: number;
  customerName: string;
  plate: string;
  brand: string;
  model: string;
  year: number;
  color: string;
  lastService: string;
};

export type ServiceStatus = 'Waiting' | 'In Progress' | 'Completed' | 'Cancelled';

export type ServiceOrder = {
  id: number;
  vehiclePlate: string;
  customerName: string;
  brand: string;
  model: string;
  description: string;
  technicianName: string;
  status: ServiceStatus;
  estimatedCost: number;
  createdAt: string;
  completedAt?: string;
};

export type Invoice = {
  id: number;
  serviceOrderId: number;
  customerName: string;
  vehiclePlate: string;
  items: { description: string; amount: number }[];
  total: number;
  status: 'Paid' | 'Unpaid';
  createdAt: string;
};

export const customers: Customer[] = [
  { id: 1, name: 'Ahmet Yılmaz', phone: '0532 123 4567', email: 'ahmet@email.com', address: 'Ankara, Çankaya', createdAt: '2024-01-15' },
  { id: 2, name: 'Fatma Demir', phone: '0541 987 6543', email: 'fatma@email.com', address: 'İstanbul, Kadıköy', createdAt: '2024-02-20' },
  { id: 3, name: 'Mehmet Kaya', phone: '0555 456 7890', email: 'mehmet@email.com', address: 'İzmir, Bornova', createdAt: '2024-03-05' },
  { id: 4, name: 'Ayşe Çelik', phone: '0506 234 5678', email: 'ayse@email.com', address: 'Bursa, Nilüfer', createdAt: '2024-04-12' },
  { id: 5, name: 'Ali Şahin', phone: '0533 876 5432', email: 'ali@email.com', address: 'Antalya, Muratpaşa', createdAt: '2024-05-18' },
  { id: 6, name: 'Zeynep Arslan', phone: '0549 345 6789', email: 'zeynep@email.com', address: 'Ankara, Keçiören', createdAt: '2024-06-01' },
];

export const vehicles: Vehicle[] = [
  { id: 1, customerId: 1, customerName: 'Ahmet Yılmaz', plate: '06 ABC 123', brand: 'Toyota', model: 'Corolla', year: 2020, color: 'White', lastService: '2024-11-10' },
  { id: 2, customerId: 1, customerName: 'Ahmet Yılmaz', plate: '06 DEF 456', brand: 'Ford', model: 'Focus', year: 2018, color: 'Black', lastService: '2024-09-22' },
  { id: 3, customerId: 2, customerName: 'Fatma Demir', plate: '34 GHI 789', brand: 'Honda', model: 'Civic', year: 2021, color: 'Silver', lastService: '2024-12-01' },
  { id: 4, customerId: 3, customerName: 'Mehmet Kaya', plate: '35 JKL 012', brand: 'Volkswagen', model: 'Golf', year: 2019, color: 'Blue', lastService: '2024-10-15' },
  { id: 5, customerId: 4, customerName: 'Ayşe Çelik', plate: '16 MNO 345', brand: 'Renault', model: 'Clio', year: 2022, color: 'Red', lastService: '2024-11-28' },
  { id: 6, customerId: 5, customerName: 'Ali Şahin', plate: '07 PQR 678', brand: 'Hyundai', model: 'i20', year: 2020, color: 'Gray', lastService: '2024-08-30' },
];

export const serviceOrders: ServiceOrder[] = [
  { id: 1001, vehiclePlate: '06 ABC 123', customerName: 'Ahmet Yılmaz', brand: 'Toyota', model: 'Corolla', description: 'Oil change and brake inspection', technicianName: 'Kemal Usta', status: 'Completed', estimatedCost: 850, createdAt: '2024-12-20', completedAt: '2024-12-20' },
  { id: 1002, vehiclePlate: '34 GHI 789', customerName: 'Fatma Demir', brand: 'Honda', model: 'Civic', description: 'Engine diagnostic and spark plug replacement', technicianName: 'Orhan Usta', status: 'In Progress', estimatedCost: 1200, createdAt: '2024-12-21' },
  { id: 1003, vehiclePlate: '35 JKL 012', customerName: 'Mehmet Kaya', brand: 'Volkswagen', model: 'Golf', description: 'Tire rotation and wheel alignment', technicianName: 'Kemal Usta', status: 'Waiting', estimatedCost: 650, createdAt: '2024-12-22' },
  { id: 1004, vehiclePlate: '16 MNO 345', customerName: 'Ayşe Çelik', brand: 'Renault', model: 'Clio', description: 'Full periodic maintenance (30,000 km)', technicianName: 'Hasan Usta', status: 'Waiting', estimatedCost: 2100, createdAt: '2024-12-22' },
  { id: 1005, vehiclePlate: '07 PQR 678', customerName: 'Ali Şahin', brand: 'Hyundai', model: 'i20', description: 'Air conditioning service and refrigerant refill', technicianName: 'Orhan Usta', status: 'Completed', estimatedCost: 950, createdAt: '2024-12-19', completedAt: '2024-12-19' },
  { id: 1006, vehiclePlate: '06 DEF 456', customerName: 'Ahmet Yılmaz', brand: 'Ford', model: 'Focus', description: 'Transmission fluid change', technicianName: 'Hasan Usta', status: 'In Progress', estimatedCost: 1500, createdAt: '2024-12-21' },
];

export const invoices: Invoice[] = [
  {
    id: 2001, serviceOrderId: 1001, customerName: 'Ahmet Yılmaz', vehiclePlate: '06 ABC 123',
    items: [{ description: 'Oil Change (5L Synthetic)', amount: 550 }, { description: 'Brake Inspection & Pad Replacement', amount: 300 }],
    total: 850, status: 'Paid', createdAt: '2024-12-20'
  },
  {
    id: 2002, serviceOrderId: 1005, customerName: 'Ali Şahin', vehiclePlate: '07 PQR 678',
    items: [{ description: 'A/C Service', amount: 400 }, { description: 'Refrigerant Refill (R134a)', amount: 550 }],
    total: 950, status: 'Unpaid', createdAt: '2024-12-19'
  },
];

export const dashboardStats = {
  totalCustomers: 6,
  activeServices: 4,
  completedToday: 2,
  monthlyRevenue: 15750,
  pendingInvoices: 1,
  totalVehicles: 6,
};
