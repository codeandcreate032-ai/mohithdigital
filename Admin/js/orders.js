// orders.js - Enhanced order management
import { db, collection, query, orderBy, getDocs, updateDoc, doc, serverTimestamp } from '../js/firebase-config.js';
export class OrderManager {
  constructor() {
    this.orders = [];
    this.currentFilter = {
      status: 'all',
      date: null,
      search: ''
    };
  }

  async loadOrders() {
    try {
      const snap = await getDocs(
        query(collection(db, 'orders'), orderBy('createdAt', 'desc'))
      );
      
      this.orders = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      this.renderOrders();
    } catch (err) {
      console.error('Error loading orders:', err);
      throw err;
    }
  }

  async updateOrderStatus(orderId, newStatus) {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: newStatus,
        lastUpdated: serverTimestamp()
      });
      
      this.showMessage(`Order status updated to ${newStatus}`, 'success');
      await this.loadOrders();
    } catch (err) {
      console.error('Error updating order status:', err);
      throw err;
    }
  }

  groupOrdersByDate(orders) {
    const groups = {};
    
    orders.forEach(order => {
      const date = order.createdAt?.toDate() || new Date();
      const dateKey = date.toISOString().split('T')[0];
      
      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      
      groups[dateKey].push(order);
    });

    return groups;
  }

  renderOrderRow(order) {
    const date = order.createdAt?.toDate() || new Date();
    const formattedDate = date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    return `
      <tr class="order-row" data-id="${order.id}">
        <td>
          <strong>#${order.id.slice(-6).toUpperCase()}</strong>
          <br>
          <small class="text-muted">${formattedDate}</small>
        </td>
        <td>
          <div class="customer-info">
            <strong>${order.customerName || 'N/A'}</strong>
            <br>
            <small>${order.customerEmail || 'N/A'}</small>
          </div>
        </td>
        <td>
          ${(order.items || []).map(item => `
            <div class="order-item">
              <span class="item-name">${item.name}</span>
              <span class="item-quantity">×${item.quantity}</span>
            </div>
          `).join('')}
        </td>
        <td>
          <div class="order-total">
            <span class="currency">${order.priceType === 'INR' ? '₹' : '$'}</span>
            <span class="amount">${order.total?.toFixed(2) || '0.00'}</span>
          </div>
        </td>
        <td>
          <span class="status-badge status-${order.status || 'pending'}">
            ${order.status || 'pending'}
          </span>
        </td>
        <td>
          <div class="order-actions">
            <button class="btn btn-icon" onclick="viewOrderDetails('${order.id}')">
              <i class="fas fa-eye"></i>
            </button>
            <button class="btn btn-icon" onclick="updateOrderStatus('${order.id}')">
              <i class="fas fa-edit"></i>
            </button>
          </div>
        </td>
      </tr>
      <tr class="order-details-row" id="orderDetails-${order.id}">
        <td colspan="6">
          <div class="order-details">
            <div class="order-info-grid">
              <div class="order-customer-details">
                <h4>Customer Details</h4>
                <p><strong>Name:</strong> ${order.customerName || 'N/A'}</p>
                <p><strong>Email:</strong> ${order.customerEmail || 'N/A'}</p>
                <p><strong>Phone:</strong> ${order.customerPhone || 'N/A'}</p>
                ${order.customerAddress ? `
                  <p><strong>Address:</strong><br>${order.customerAddress}</p>
                ` : ''}
              </div>
              <div class="order-items-details">
                <h4>Order Items</h4>
                <table class="items-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Price</th>
                      <th>Qty</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${(order.items || []).map(item => `
                      <tr>
                        <td>${item.name}</td>
                        <td>${order.priceType === 'INR' ? '₹' : '$'}${item.price?.toFixed(2)}</td>
                        <td>${item.quantity}</td>
                        <td>${order.priceType === 'INR' ? '₹' : '$'}${(item.price * item.quantity).toFixed(2)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colspan="3"><strong>Total</strong></td>
                      <td><strong>${order.priceType === 'INR' ? '₹' : '$'}${order.total?.toFixed(2)}</strong></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
            ${order.notes ? `
              <div class="order-notes">
                <h4>Notes</h4>
                <p>${order.notes}</p>
              </div>
            ` : ''}
            <div class="order-timeline">
              <h4>Order Timeline</h4>
              <div class="timeline">
                <div class="timeline-item">
                  <div class="timeline-point"></div>
                  <div class="timeline-content">
                    <p class="timeline-date">${formattedDate}</p>
                    <p class="timeline-title">Order Placed</p>
                  </div>
                </div>
                ${order.statusUpdates ? Object.entries(order.statusUpdates).map(([status, timestamp]) => `
                  <div class="timeline-item">
                    <div class="timeline-point"></div>
                    <div class="timeline-content">
                      <p class="timeline-date">${timestamp.toDate().toLocaleString()}</p>
                      <p class="timeline-title">Status updated to ${status}</p>
                    </div>
                  </div>
                `).join('') : ''}
              </div>
            </div>
          </div>
        </td>
      </tr>
    `;
  }

  renderOrders() {
    const container = document.getElementById('ordersContainer');
    if (!container) return;

    let filteredOrders = this.orders;

    // Apply filters
    if (this.currentFilter.status !== 'all') {
      filteredOrders = filteredOrders.filter(o => o.status === this.currentFilter.status);
    }

    if (this.currentFilter.date) {
      const filterDate = new Date(this.currentFilter.date);
      filteredOrders = filteredOrders.filter(o => {
        const orderDate = o.createdAt?.toDate() || new Date();
        return orderDate.toISOString().split('T')[0] === filterDate.toISOString().split('T')[0];
      });
    }

    if (this.currentFilter.search) {
      const search = this.currentFilter.search.toLowerCase();
      filteredOrders = filteredOrders.filter(o => 
        o.id.toLowerCase().includes(search) ||
        o.customerName?.toLowerCase().includes(search) ||
        o.customerEmail?.toLowerCase().includes(search)
      );
    }

    // Group orders by date
    const groupedOrders = this.groupOrdersByDate(filteredOrders);
    const dates = Object.keys(groupedOrders).sort().reverse();

    container.innerHTML = dates.length > 0
      ? dates.map(date => `
          <div class="orders-date-group">
            <h3 class="date-header">${new Date(date).toLocaleDateString('en-US', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            })}</h3>
            <div class="table-container">
              <table class="orders-table">
                <thead>
                  <tr>
                    <th>Order ID</th>
                    <th>Customer</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${groupedOrders[date].map(order => this.renderOrderRow(order)).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `).join('')
      : '<div class="empty-state">No orders found</div>';
  }

  showMessage(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }
}