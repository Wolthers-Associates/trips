# Wolthers & Associates Trip Management System - API Documentation

## Overview

This document provides comprehensive documentation for all public APIs, functions, and components of the Wolthers & Associates Trip Management System. This system manages trip itineraries, user authentication, vehicle fleet management, and company relationships for coffee industry professionals.

## Table of Contents

1. [Authentication APIs](#authentication-apis)
2. [Trip Management APIs](#trip-management-apis)
3. [User Management APIs](#user-management-apis)
4. [Vehicle Management APIs](#vehicle-management-apis)
5. [Company Management APIs](#company-management-apis)
6. [Expense Management APIs](#expense-management-apis)
7. [Data Models](#data-models)
8. [Frontend Components](#frontend-components)
9. [Configuration](#configuration)

## Authentication APIs

### Base Configuration
- **Base URL**: `/api/auth/`
- **Content-Type**: `application/json`
- **Authentication**: Session-based with Microsoft Office 365 integration

### 1. Login Endpoint
**POST** `/api/auth/login.php`

Handles multiple authentication methods:
- Microsoft Office 365 login
- Regular user account login (email/password)
- Trip-specific passcode access

#### Request Body
```typescript
interface LoginRequest {
  login_type: 'office365' | 'regular' | 'passcode';
  username?: string; // For regular login
  password?: string; // For regular login
  access_token?: string; // For Office 365
  trip_code?: string; // For passcode access
  timezone?: string; // User's timezone (default: 'UTC')
}
```

#### Response
```typescript
interface LoginResponse {
  success: boolean;
  user?: {
    id: string;
    name: string;
    email: string;
    role: 'admin' | 'employee' | 'partner' | 'user';
  };
  auth_type: 'office365' | 'regular' | 'passcode';
  session_id: string;
  error?: string;
}
```

#### Example Usage
```typescript
// Office 365 Login
const response = await fetch('/api/auth/login.php', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    login_type: 'office365',
    access_token: 'microsoft_access_token',
    timezone: 'America/New_York'
  })
});

// Regular Login
const response = await fetch('/api/auth/login.php', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    login_type: 'regular',
    username: 'user@example.com',
    password: 'password123',
    timezone: 'UTC'
  })
});
```

### 2. Logout Endpoint
**POST** `/api/auth/logout.php`

#### Response
```typescript
interface LogoutResponse {
  success: boolean;
  message: string;
}
```

### 3. Check User Status
**GET** `/api/auth/check-user.php`

#### Response
```typescript
interface UserStatusResponse {
  authenticated: boolean;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    company_id?: string;
    company_role?: string;
  };
  session_valid: boolean;
}
```

### 4. Microsoft Auth Configuration
**GET** `/api/auth/microsoft-config.php`

#### Response
```typescript
interface MicrosoftConfigResponse {
  client_id: string;
  tenant_id: string;
  redirect_uri: string;
  scopes: string[];
}
```

## Trip Management APIs

### Base Configuration
- **Base URL**: `/api/trips/`
- **Authentication**: Required for most endpoints

### 1. List Trips
**GET** `/api/trips/list.php`

#### Query Parameters
```typescript
interface TripListParams {
  status?: 'all' | 'upcoming' | 'past' | 'planned' | 'active' | 'completed';
  limit?: number; // Max 100, default 50
  offset?: number; // Default 0
}
```

#### Response
```typescript
interface TripListResponse {
  success: boolean;
  trips: Trip[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    has_more: boolean;
  };
  user_access: {
    role: string;
    trip_access?: string;
    can_create: boolean;
  };
}

interface Trip {
  id: string;
  title: string;
  description?: string;
  slug: string;
  start_date: string;
  end_date: string;
  status: 'planned' | 'active' | 'completed' | 'cancelled';
  destination_country?: string;
  destination_region?: string;
  trip_type?: string;
  max_participants?: number;
  current_participants: number;
  created_by_name?: string;
  map_image_url?: string;
  featured_image_url?: string;
  vehicle_type?: string;
  driver_name?: string;
  created_at: string;
  updated_at: string;
  access_code?: string; // Admin/employee only
  notes?: string; // Admin/employee only
}
```

### 2. Get Trip Details
**GET** `/api/trips/get.php`

#### Query Parameters
```typescript
interface TripGetParams {
  id: string;
  include_participants?: boolean;
  include_logistics?: boolean;
  include_notes?: boolean;
}
```

#### Response
```typescript
interface TripDetailResponse {
  success: boolean;
  trip: TripDetail;
  participants?: TripParticipant[];
  logistics?: TripLogistics;
  notes?: TripNote[];
}

interface TripDetail extends Trip {
  itinerary?: ItineraryDay[];
  partner_codes?: string[];
  partner_emails?: string[];
  is_public: boolean;
}

interface ItineraryDay {
  day: number;
  date: string;
  activities: ItineraryActivity[];
}

interface ItineraryActivity {
  id: string;
  time: string;
  title: string;
  description?: string;
  location?: string;
  duration?: number;
  type: 'transport' | 'visit' | 'meeting' | 'meal' | 'break' | 'other';
}
```

## User Management APIs

### Base Configuration
- **Base URL**: `/api/users/`
- **Authentication**: Admin/Employee required

### 1. Link Users to Companies
**POST** `/api/users/link-companies.php`

#### Request Body
```typescript
interface LinkCompaniesRequest {
  user_id: string;
  company_id: string;
  company_role: 'staff' | 'senior' | 'admin';
  can_see_company_trips: boolean;
}
```

#### Response
```typescript
interface LinkCompaniesResponse {
  success: boolean;
  message: string;
  user?: {
    id: string;
    name: string;
    email: string;
    company_id: string;
    company_role: string;
    can_see_company_trips: boolean;
  };
}
```

## Vehicle Management APIs

### Base Configuration
- **Base URL**: `/api/vehicles/`
- **Authentication**: Required

### 1. List Vehicles
**GET** `/api/vehicles/list.php`

#### Response
```typescript
interface VehicleListResponse {
  success: boolean;
  vehicles: Vehicle[];
  summary: {
    total: number;
    available: number;
    assigned: number;
    maintenance: number;
  };
}

interface Vehicle {
  id: number;
  make: string;
  model: string;
  year?: number;
  licensePlate: string;
  vehicleType: 'suv' | 'pickup' | 'van' | 'sedan' | 'car' | 'bus';
  capacity: number;
  status: 'available' | 'assigned' | 'maintenance' | 'retired';
  location?: string;
  notes?: string;
  displayName: string;
  currentAssignments: number;
  upcomingTrips: string[];
  isAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}
```

### 2. Manage Vehicles
**POST** `/api/vehicles/manage.php`

#### Request Body
```typescript
interface VehicleManageRequest {
  action: 'create' | 'update' | 'delete';
  vehicle?: VehicleData;
  vehicle_id?: number;
}

interface VehicleData {
  make: string;
  model: string;
  year?: number;
  license_plate: string;
  vehicle_type: string;
  capacity: number;
  status: string;
  location?: string;
  notes?: string;
}
```

### 3. Maintenance Logs
**GET** `/api/vehicles/maintenance.php`

#### Query Parameters
```typescript
interface MaintenanceParams {
  vehicle_id?: number;
  limit?: number;
  offset?: number;
}
```

#### Response
```typescript
interface MaintenanceResponse {
  success: boolean;
  logs: MaintenanceLog[];
}

interface MaintenanceLog {
  id: number;
  vehicle_id: number;
  type: 'routine' | 'repair' | 'inspection' | 'other';
  description: string;
  cost?: number;
  date: string;
  next_date?: string;
  status: 'scheduled' | 'completed' | 'overdue';
}
```

### 4. Driver Logs
**GET** `/api/vehicles/driver-logs.php`

#### Response
```typescript
interface DriverLogsResponse {
  success: boolean;
  logs: DriverLog[];
}

interface DriverLog {
  id: number;
  vehicle_id: number;
  driver_name: string;
  trip_id?: number;
  start_time: string;
  end_time?: string;
  distance?: number;
  fuel_consumed?: number;
  notes?: string;
}
```

## Company Management APIs

### Base Configuration
- **Base URL**: `/api/companies/`
- **Authentication**: Admin/Employee required

### 1. Manage Companies
**POST** `/api/companies/manage.php`

#### Request Body
```typescript
interface CompanyManageRequest {
  action: 'create' | 'update' | 'delete' | 'list';
  company?: CompanyData;
  company_id?: number;
  limit?: number;
  offset?: number;
}

interface CompanyData {
  full_name: string;
  fantasy_name?: string;
  company_type: 'importer' | 'exporter' | 'roaster' | 'distributor' | 'retailer' | 'consultant' | 'other';
  address?: string;
  city?: string;
  country?: string;
  postal_code?: string;
  phone?: string;
  email?: string;
  website?: string;
  registration_number?: string;
  tax_id?: string;
  logo_url?: string;
  status: 'active' | 'inactive' | 'suspended';
}
```

#### Response
```typescript
interface CompanyResponse {
  success: boolean;
  companies?: Company[];
  company?: Company;
  message?: string;
  pagination?: {
    total: number;
    limit: number;
    offset: number;
    has_more: boolean;
  };
}

interface Company {
  id: number;
  full_name: string;
  fantasy_name?: string;
  company_type: string;
  address?: string;
  city?: string;
  country?: string;
  postal_code?: string;
  phone?: string;
  email?: string;
  website?: string;
  registration_number?: string;
  tax_id?: string;
  logo_url?: string;
  status: string;
  created_at: string;
  updated_at: string;
  user_count?: number;
}
```

## Expense Management APIs

### Base Configuration
- **Base URL**: `/api/expenses/`
- **Authentication**: Required

### 1. Create Expense
**POST** `/api/expenses/create-expense.php`

#### Request Body
```typescript
interface CreateExpenseRequest {
  trip_id: string;
  category: string;
  amount: number;
  currency: string;
  description: string;
  date: string;
  receipt_url?: string;
  notes?: string;
}
```

#### Response
```typescript
interface CreateExpenseResponse {
  success: boolean;
  expense: Expense;
  message: string;
}

interface Expense {
  id: number;
  trip_id: string;
  category: string;
  amount: number;
  currency: string;
  description: string;
  date: string;
  receipt_url?: string;
  notes?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}
```

### 2. Upload Receipt
**POST** `/api/expenses/upload-receipt.php`

#### Request Body (FormData)
```typescript
interface UploadReceiptRequest {
  file: File;
  expense_id?: number;
  trip_id?: string;
}
```

#### Response
```typescript
interface UploadReceiptResponse {
  success: boolean;
  receipt_url: string;
  message: string;
}
```

## Data Models

### User Model
```typescript
interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'employee' | 'partner' | 'user';
  company_id?: number;
  company_role?: 'staff' | 'senior' | 'admin';
  can_see_company_trips: boolean;
  office365_id?: string;
  status: 'active' | 'inactive' | 'suspended';
  last_login_at?: string;
  last_login_at_utc?: string;
  last_login_timezone?: string;
  created_at: string;
  updated_at: string;
}
```

### Trip Participant Model
```typescript
interface TripParticipant {
  id: number;
  trip_id: string;
  user_id?: string;
  email: string;
  name: string;
  role: 'participant' | 'guide' | 'driver' | 'coordinator';
  confirmed: boolean;
  dietary_restrictions?: string;
  special_requirements?: string;
  created_at: string;
}
```

### Trip Logistics Model
```typescript
interface TripLogistics {
  id: number;
  trip_id: string;
  vehicle_type?: string;
  driver_name?: string;
  accommodation_details?: string;
  transportation_notes?: string;
  emergency_contacts?: string;
  insurance_info?: string;
  created_at: string;
  updated_at: string;
}
```

## Configuration

### Environment Variables
```typescript
interface EnvironmentConfig {
  // Database
  DB_HOST: string;
  DB_NAME: string;
  DB_USER: string;
  DB_PASSWORD: string;
  
  // Microsoft Office 365
  OFFICE365_CLIENT_ID: string;
  OFFICE365_CLIENT_SECRET: string;
  OFFICE365_TENANT_ID: string;
  
  // Application
  JWT_SECRET: string;
  SESSION_TIMEOUT: number;
  ENVIRONMENT: 'development' | 'production';
  
  // Email (SMTP)
  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_USER: string;
  SMTP_PASSWORD: string;
  
  // File Upload
  UPLOAD_MAX_SIZE: number;
  UPLOAD_ALLOWED_TYPES: string[];
  UPLOAD_PATH: string;
}
```

### API Configuration
```typescript
interface APIConfig {
  base_url: string;
  version: string;
  timeout: number;
  retry_attempts: number;
  headers: Record<string, string>;
}
```

## Error Handling

### Standard Error Response
```typescript
interface APIError {
  error: string;
  status: number;
  timestamp: string;
  details?: any;
}
```

### Common HTTP Status Codes
- `200` - Success
- `201` - Created
- `400` - Bad Request
- `401` - Unauthorized
- `403` - Forbidden
- `404` - Not Found
- `405` - Method Not Allowed
- `422` - Validation Error
- `500` - Internal Server Error

## Rate Limiting

The API implements rate limiting to prevent abuse:
- **Authentication endpoints**: 5 requests per minute per IP
- **Data endpoints**: 100 requests per minute per authenticated user
- **File upload endpoints**: 10 requests per minute per authenticated user

## Security Considerations

1. **Authentication**: Session-based with Microsoft Office 365 integration
2. **Authorization**: Role-based access control (RBAC)
3. **Data Validation**: Input sanitization and validation on all endpoints
4. **CORS**: Configured for cross-origin requests
5. **HTTPS**: All production endpoints require HTTPS
6. **SQL Injection Protection**: Prepared statements used throughout
7. **XSS Protection**: Output encoding and CSP headers
8. **CSRF Protection**: Session-based CSRF tokens

## Migration to React/TypeScript/Supabase

### Key Considerations

1. **Authentication**: Replace PHP sessions with Supabase Auth
2. **Database**: Migrate from MySQL to Supabase PostgreSQL
3. **File Storage**: Use Supabase Storage for file uploads
4. **Real-time**: Implement Supabase real-time subscriptions
5. **API Layer**: Create TypeScript interfaces for all data models
6. **State Management**: Use React Context or Redux for global state
7. **Component Architecture**: Break down into reusable React components
8. **Type Safety**: Implement comprehensive TypeScript types

### Recommended Migration Steps

1. Set up Supabase project and configure authentication
2. Create database schema in Supabase
3. Migrate data from existing MySQL database
4. Create TypeScript interfaces for all data models
5. Implement authentication flow with Supabase Auth
6. Create React components for each major feature
7. Implement API layer using Supabase client
8. Add real-time subscriptions for live updates
9. Test and optimize performance
10. Deploy and monitor

This documentation provides a comprehensive foundation for recreating the Wolthers & Associates Trip Management System using modern web technologies.