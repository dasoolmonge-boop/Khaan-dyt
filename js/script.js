// ============================================
// Telegram Mini App для этно-тура "Хаан-Дыт"
// С формой данных и уведомлениями админу
// ============================================

(function() {
    // --- Инициализация Telegram Web App ---
    const tg = window.Telegram.WebApp;
    tg.expand();
    tg.ready();

    // URL вашего сервера
    const API_URL = 'http://localhost:3000/api';

    // ID администратора для уведомлений
    const ADMIN_ID = 123456789; // Замените на реальный ID

    // Информация о юртах
    const yurts = [
        { id: 1, name: 'Малая юрта №1', priceWeekday: 10000, priceWeekend: 15000, capacity: 4 },
        { id: 2, name: 'Малая юрта №2', priceWeekday: 10000, priceWeekend: 15000, capacity: 4 },
        { id: 3, name: 'Малая юрта №3', priceWeekday: 10000, priceWeekend: 15000, capacity: 4 },
        { id: 4, name: 'Большая юрта №4', priceWeekday: 15000, priceWeekend: 20000, capacity: 6 }
    ];

    // Дополнительные услуги
    const services = [
        { id: 'bath', name: 'Баня с юртой', price: 6000 },
        { id: 'tub', name: 'Банный чан', price: 5000 },
        { id: 'extraHour', name: 'Доп. час бани', price: 2000 },
        { id: 'buffet', name: 'Фуршет (10 чел)', price: 12500 },
        { id: 'wedding', name: 'Выездная регистрация', price: 40000 }
    ];

    // --- Состояние приложения ---
    let state = {
        selectedYurtId: null,
        startDate: null,
        endDate: null,
        selectedServices: {},
        currentMonth: new Date(),
        bookedDates: [],
        allBookings: [],
        userData: {
            name: '',
            phone: '',
            email: '',
            comment: ''
        },
        isLoading: false,
    };

    // Таймер для автообновления ТОЛЬКО календаря
    let calendarUpdateInterval = null;

    // --- DOM элементы ---
    const dom = {
        yurtsContainer: document.getElementById('yurtsContainer'),
        calendarGrid: document.getElementById('calendarGrid'),
        prevMonthBtn: document.getElementById('prevMonthBtn'),
        nextMonthBtn: document.getElementById('nextMonthBtn'),
        currentMonthDisplay: document.getElementById('currentMonthDisplay'),
        servicesContainer: document.getElementById('servicesContainer'),
        bookButton: document.getElementById('bookButton'),
        resetButton: document.getElementById('resetButton'),
        adminButtonContainer: document.getElementById('adminButtonContainer'),
        toggleAdminPanel: document.getElementById('toggleAdminPanel'),
        adminModalOverlay: document.getElementById('adminModalOverlay'),
        closeAdminModal: document.getElementById('closeAdminModal'),
        cartItems: document.getElementById('cartItems'),
        cartEmptyMessage: document.getElementById('cartEmptyMessage'),
        cartItemsCount: document.getElementById('cartItemsCount'),
        cartTotalPrice: document.getElementById('cartTotalPrice'),
    };

    // ===== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ =====

    function formatDate(date) {
        if (!date) return null;
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    function parseDate(dateStr) {
        if (!dateStr) return null;
        const [year, month, day] = dateStr.split('-').map(Number);
        return new Date(year, month - 1, day);
    }

    function isPastDate(date) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return date < today;
    }

    function isWeekend(date) {
        const day = date.getDay();
        return day === 0 || day === 6;
    }

    function getYurtPrice(yurt, date) {
        if (!date) return yurt.priceWeekday;
        return isWeekend(date) ? yurt.priceWeekend : yurt.priceWeekday;
    }

    // ===== РАБОТА С БАЗОЙ ДАННЫХ (ТОЛЬКО ДЛЯ КАЛЕНДАРЯ) =====

    async function loadBookedDatesForYurt(yurtId) {
        if (!yurtId) return [];

        try {
            const response = await fetch(`${API_URL}/bookings/${yurtId}`);
            if (!response.ok) throw new Error('Ошибка загрузки данных');

            const bookings = await response.json();

            // Преобразуем бронирования в массив занятых дат
            const bookedDates = [];
            bookings.forEach(booking => {
                const start = parseDate(booking.start_date);
                const end = parseDate(booking.end_date);

                if (start && end) {
                    let currentDate = new Date(start);
                    while (currentDate <= end) {
                        bookedDates.push(formatDate(currentDate));
                        currentDate.setDate(currentDate.getDate() + 1);
                    }
                }
            });

            return [...new Set(bookedDates)];
        } catch (error) {
            console.error('Ошибка загрузки занятых дат:', error);
            return [];
        }
    }

    // Функция для обновления ТОЛЬКО календаря
    async function updateCalendarOnly() {
        if (!state.selectedYurtId || state.isLoading) return;

        state.isLoading = true;

        // Показываем индикатор загрузки только на календаре
        showCalendarLoading();

        try {
            // Загружаем только занятые даты для выбранной юрты
            const bookedDates = await loadBookedDatesForYurt(state.selectedYurtId);
            state.bookedDates = bookedDates;

            // Обновляем только календарь, не трогая остальную часть страницы
            renderCalendarGrid();
        } catch (error) {
            console.error('Ошибка обновления календаря:', error);
        } finally {
            state.isLoading = false;
            hideCalendarLoading();
        }
    }

    function showCalendarLoading() {
        const calendarGrid = document.getElementById('calendarGrid');
        if (!calendarGrid) return;

        calendarGrid.style.opacity = '0.5';
        calendarGrid.style.pointerEvents = 'none';
    }

    function hideCalendarLoading() {
        const calendarGrid = document.getElementById('calendarGrid');
        if (!calendarGrid) return;

        calendarGrid.style.opacity = '1';
        calendarGrid.style.pointerEvents = 'auto';
    }

    // Запуск автообновления ТОЛЬКО календаря
    function startCalendarAutoUpdate() {
        if (calendarUpdateInterval) {
            clearInterval(calendarUpdateInterval);
        }

        // Обновляем каждые 5 секунд только календарь
        calendarUpdateInterval = setInterval(() => {
            if (state.selectedYurtId && !state.isLoading) {
                updateCalendarOnly();
            }
        }, 5000);
    }

    function stopCalendarAutoUpdate() {
        if (calendarUpdateInterval) {
            clearInterval(calendarUpdateInterval);
            calendarUpdateInterval = null;
        }
    }

    // ===== ОТРИСОВКА КОМПОНЕНТОВ =====

    function renderYurts() {
        if (!dom.yurtsContainer) return;

        let html = '';
        yurts.forEach(yurt => {
            const isSelected = state.selectedYurtId === yurt.id;
            const selectedClass = isSelected ? 'selected' : '';

            html += `
                <div class="yurt-card ${selectedClass}" data-yurt-id="${yurt.id}">
                    <div class="yurt-name">${yurt.name}</div>
                    <div class="yurt-price">
                        <span class="price-highlight">${yurt.priceWeekday.toLocaleString()}₽</span> будни /
                        <span class="price-highlight">${yurt.priceWeekend.toLocaleString()}₽</span> вых.
                    </div>
                    <div class="yurt-capacity">👥 до ${yurt.capacity} чел</div>
                </div>
            `;
        });

        dom.yurtsContainer.innerHTML = html;

        document.querySelectorAll('.yurt-card').forEach(card => {
            card.addEventListener('click', () => {
                const yurtId = parseInt(card.dataset.yurtId);
                selectYurt(yurtId);
            });
        });
    }

    async function selectYurt(yurtId) {
        if (state.selectedYurtId === yurtId) return;

        state.selectedYurtId = yurtId;
        state.startDate = null;
        state.endDate = null;

        // Загружаем занятые даты для новой юрты
        const bookedDates = await loadBookedDatesForYurt(yurtId);
        state.bookedDates = bookedDates;

        renderYurts();
        renderCalendarGrid(); // Только сетка календаря, без заголовка
        updateCart();

        // Запускаем автообновление календаря
        startCalendarAutoUpdate();
    }

    // Отдельная функция для отрисовки только сетки календаря
    function renderCalendarGrid() {
        if (!dom.calendarGrid) return;

        const year = state.currentMonth.getFullYear();
        const month = state.currentMonth.getMonth();

        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);

        let startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
        const totalDays = lastDay.getDate();
        const rows = Math.ceil((startOffset + totalDays) / 7);

        let calendarHtml = '';
        let dayCounter = 1;

        for (let i = 0; i < rows; i++) {
            for (let j = 0; j < 7; j++) {
                const cellIndex = i * 7 + j;

                if (cellIndex < startOffset || dayCounter > totalDays) {
                    calendarHtml += '<div class="calendar-day empty"></div>';
                } else {
                    const currentDate = new Date(year, month, dayCounter);
                    const dateStr = formatDate(currentDate);

                    const isPast = isPastDate(currentDate);
                    const isBooked = state.bookedDates.includes(dateStr);
                    const isStart = state.startDate && formatDate(state.startDate) === dateStr;
                    const isEnd = state.endDate && formatDate(state.endDate) === dateStr;
                    const isInRange = state.startDate && state.endDate &&
                                     currentDate >= state.startDate &&
                                     currentDate <= state.endDate;

                    let className = 'calendar-day';

                    if (isPast) {
                        className += ' past';
                    } else if (isBooked) {
                        className += ' booked';
                    } else if (isStart || isEnd || isInRange) {
                        className += ' selected';
                    }

                    calendarHtml += `<div class="${className}" data-date="${dateStr}">${dayCounter}</div>`;
                    dayCounter++;
                }
            }
        }

        dom.calendarGrid.innerHTML = calendarHtml;

        // Добавляем обработчики
        document.querySelectorAll('.calendar-day:not(.empty):not(.past):not(.booked)').forEach(day => {
            day.addEventListener('click', (e) => {
                if (!state.selectedYurtId) {
                    tg.showAlert('Сначала выберите юрту.');
                    return;
                }

                const dateStr = e.currentTarget.dataset.date;
                const clickedDate = parseDate(dateStr);
                handleDateSelection(clickedDate);
            });
        });
    }

    function renderCalendar() {
        // Обновляем только заголовок месяца
        const year = state.currentMonth.getFullYear();
        const month = state.currentMonth.getMonth();
        const monthNames = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
            'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
        dom.currentMonthDisplay.textContent = `${monthNames[month]} ${year}`;

        // Отрисовываем сетку
        renderCalendarGrid();
    }

    function handleDateSelection(clickedDate) {
        if (!state.startDate || (state.startDate && state.endDate)) {
            state.startDate = clickedDate;
            state.endDate = null;
        } else {
            if (clickedDate < state.startDate) {
                state.endDate = state.startDate;
                state.startDate = clickedDate;
            } else {
                state.endDate = clickedDate;
            }
        }

        renderCalendarGrid();
        updateCart();
    }

    function renderServices() {
        if (!dom.servicesContainer) return;

        let html = '';
        services.forEach(service => {
            const checked = state.selectedServices[service.id] ? 'checked' : '';
            html += `
                <label class="service-item">
                    <input type="checkbox" class="service-checkbox" data-service-id="${service.id}" ${checked}>
                    <span class="service-info">
                        <span class="service-name">${service.name}</span>
                        <span class="service-price">${service.price.toLocaleString()} ₽</span>
                    </span>
                </label>
            `;
        });

        dom.servicesContainer.innerHTML = html;

        document.querySelectorAll('.service-checkbox').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const serviceId = e.target.dataset.serviceId;
                state.selectedServices[serviceId] = e.target.checked;
                updateCart();
            });
        });
    }

    // ===== КОРЗИНА =====

    function updateCart() {
        const total = calculateTotal();

        if (dom.cartTotalPrice) {
            dom.cartTotalPrice.textContent = `${total.toLocaleString('ru-RU')} ₽`;
        }

        // Собираем элементы для корзины
        const cartItems = [];

        if (state.selectedYurtId) {
            const yurt = yurts.find(y => y.id === state.selectedYurtId);
            if (yurt) {
                const pricePerNight = state.startDate ? getYurtPrice(yurt, state.startDate) : yurt.priceWeekday;
                const nights = state.startDate && state.endDate ?
                    Math.ceil(Math.abs(state.endDate - state.startDate) / (1000 * 60 * 60 * 24)) : 1;

                let dateText = '';
                if (state.startDate) {
                    dateText = formatDate(state.startDate);
                    if (state.endDate) {
                        dateText += ' - ' + formatDate(state.endDate);
                    }
                }

                cartItems.push({
                    type: 'yurt',
                    icon: '🏕️',
                    name: yurt.name,
                    details: dateText,
                    price: pricePerNight * nights
                });
            }
        }

        Object.keys(state.selectedServices).forEach(serviceId => {
            if (state.selectedServices[serviceId]) {
                const service = services.find(s => s.id === serviceId);
                if (service) {
                    cartItems.push({
                        type: 'service',
                        icon: '✨',
                        name: service.name,
                        price: service.price
                    });
                }
            }
        });

        if (dom.cartItemsCount) {
            dom.cartItemsCount.textContent = cartItems.length;
        }

        if (dom.cartItems && dom.cartEmptyMessage) {
            if (cartItems.length === 0) {
                dom.cartEmptyMessage.style.display = 'block';
                dom.cartItems.innerHTML = '';
            } else {
                dom.cartEmptyMessage.style.display = 'none';

                let itemsHtml = '';
                cartItems.forEach(item => {
                    itemsHtml += `
                        <div class="cart-item">
                            <span class="cart-item-icon">${item.icon}</span>
                            <div class="cart-item-details">
                                <div class="cart-item-name">${item.name}</div>
                                <div class="cart-item-price">${item.details ? item.details + ' • ' : ''}${item.price.toLocaleString()} ₽</div>
                            </div>
                        </div>
                    `;
                });

                dom.cartItems.innerHTML = itemsHtml;
            }
        }

        if (dom.bookButton) {
            dom.bookButton.disabled = !(state.selectedYurtId && state.startDate);
        }
    }

    function calculateTotal() {
        if (!state.selectedYurtId || !state.startDate) return 0;

        const yurt = yurts.find(y => y.id === state.selectedYurtId);
        if (!yurt) return 0;

        let total = 0;
        let nights = 1;

        if (state.startDate && state.endDate) {
            const diffTime = Math.abs(state.endDate - state.startDate);
            nights = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        }

        const pricePerNight = getYurtPrice(yurt, state.startDate);
        total += pricePerNight * nights;

        Object.keys(state.selectedServices).forEach(serviceId => {
            if (state.selectedServices[serviceId]) {
                const service = services.find(s => s.id === serviceId);
                if (service) total += service.price;
            }
        });

        return total;
    }

    // ===== МОДАЛЬНОЕ ОКНО С ФОРМОЙ ДАННЫХ =====

    function showUserDataModal() {
        // Создаем модальное окно
        const modalOverlay = document.createElement('div');
        modalOverlay.className = 'modal-overlay';
        modalOverlay.id = 'userDataModal';
        modalOverlay.style.display = 'flex';

        modalOverlay.innerHTML = `
            <div class="modal-content user-data-modal">
                <div class="modal-header">
                    <h3>Ваши данные</h3>
                    <button class="modal-close" id="closeUserDataModal">&times;</button>
                </div>
                <div class="user-data-form">
                    <div class="form-group">
                        <label for="userName">Ваше имя *</label>
                        <input type="text" id="userName" class="form-input" placeholder="Как к вам обращаться?" value="${state.userData.name}">
                    </div>
                    <div class="form-group">
                        <label for="userPhone">Телефон *</label>
                        <input type="tel" id="userPhone" class="form-input" placeholder="+7 (___) ___-__-__" value="${state.userData.phone}">
                    </div>
                    <div class="form-group">
                        <label for="userEmail">Email</label>
                        <input type="email" id="userEmail" class="form-input" placeholder="example@mail.ru" value="${state.userData.email}">
                    </div>
                    <div class="form-group">
                        <label for="userComment">Комментарий</label>
                        <textarea id="userComment" class="form-input" rows="3" placeholder="Ваши пожелания...">${state.userData.comment}</textarea>
                    </div>
                    <div class="booking-summary">
                        <h4>Ваш заказ:</h4>
                        <div id="modalCartItems"></div>
                        <div class="summary-total">
                            <strong>Итого:</strong> <span id="modalTotalPrice">${calculateTotal().toLocaleString()} ₽</span>
                        </div>
                    </div>
                    <div class="form-actions">
                        <button class="btn btn-secondary" id="cancelBooking">Отмена</button>
                        <button class="btn btn-primary" id="confirmBooking">Подтвердить бронь</button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(modalOverlay);

        // Заполняем корзину в модальном окне
        fillModalCart();

        // Обработчики
        document.getElementById('closeUserDataModal').onclick = () => {
            document.body.removeChild(modalOverlay);
        };

        document.getElementById('cancelBooking').onclick = () => {
            document.body.removeChild(modalOverlay);
        };

        document.getElementById('confirmBooking').onclick = async () => {
            const name = document.getElementById('userName').value.trim();
            const phone = document.getElementById('userPhone').value.trim();

            if (!name || !phone) {
                tg.showAlert('Пожалуйста, заполните имя и телефон');
                return;
            }

            // Сохраняем данные пользователя
            state.userData = {
                name: name,
                phone: phone,
                email: document.getElementById('userEmail').value.trim(),
                comment: document.getElementById('userComment').value.trim()
            };

            document.body.removeChild(modalOverlay);
            await processBooking();
        };

        modalOverlay.addEventListener('click', (e) => {
            if (e.target === modalOverlay) {
                document.body.removeChild(modalOverlay);
            }
        });
    }

    function fillModalCart() {
        const modalCartItems = document.getElementById('modalCartItems');
        if (!modalCartItems) return;

        let html = '';
        const total = calculateTotal();

        if (state.selectedYurtId) {
            const yurt = yurts.find(y => y.id === state.selectedYurtId);
            if (yurt) {
                const nights = state.startDate && state.endDate ?
                    Math.ceil(Math.abs(state.endDate - state.startDate) / (1000 * 60 * 60 * 24)) : 1;
                const pricePerNight = getYurtPrice(yurt, state.startDate);

                html += `
                    <div class="modal-cart-item">
                        <span>🏕️ ${yurt.name}</span>
                        <span>${(pricePerNight * nights).toLocaleString()} ₽</span>
                    </div>
                `;
            }
        }

        Object.keys(state.selectedServices).forEach(serviceId => {
            if (state.selectedServices[serviceId]) {
                const service = services.find(s => s.id === serviceId);
                if (service) {
                    html += `
                        <div class="modal-cart-item">
                            <span>✨ ${service.name}</span>
                            <span>${service.price.toLocaleString()} ₽</span>
                        </div>
                    `;
                }
            }
        });

        modalCartItems.innerHTML = html;
        document.getElementById('modalTotalPrice').textContent = total.toLocaleString() + ' ₽';
    }

    // ===== БРОНИРОВАНИЕ С УВЕДОМЛЕНИЕМ АДМИНУ =====

    async function processBooking() {
        if (!state.selectedYurtId || !state.startDate) {
            tg.showAlert('Выберите юрту и дату заезда.');
            return;
        }

        const yurt = yurts.find(y => y.id === state.selectedYurtId);
        const user = tg.initDataUnsafe?.user;

        const bookingData = {
            yurtId: state.selectedYurtId,
            yurtName: yurt.name,
            startDate: formatDate(state.startDate),
            endDate: state.endDate ? formatDate(state.endDate) : formatDate(state.startDate),
            services: Object.keys(state.selectedServices).filter(id => state.selectedServices[id]),
            servicesDetails: Object.keys(state.selectedServices)
                .filter(id => state.selectedServices[id])
                .map(id => services.find(s => s.id === id)),
            totalPrice: calculateTotal(),
            userId: user?.id || null,
            userName: state.userData.name,
            userPhone: state.userData.phone,
            userEmail: state.userData.email,
            userComment: state.userData.comment,
            telegramUser: user ? `${user.first_name} ${user.last_name || ''} (@${user.username || 'нет username'})` : 'Не авторизован'
        };

        try {
            // Отправляем данные в Telegram (для бота)
            tg.sendData(JSON.stringify(bookingData));

            // Сохраняем в базу данных
            const response = await fetch(`${API_URL}/bookings`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(bookingData)
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Ошибка сохранения');
            }

            // Отправляем уведомление администратору (через бота)
            await sendAdminNotification(bookingData);

            tg.showAlert('✅ Бронирование отправлено! Мы свяжемся с вами в ближайшее время.');

            if (tg.HapticFeedback) {
                tg.HapticFeedback.notification('success');
            }

            // Обновляем календарь
            await updateCalendarOnly();

            // Сбрасываем форму
            resetForm();

        } catch (error) {
            console.error('Ошибка бронирования:', error);
            tg.showAlert('❌ Ошибка при бронировании. Попробуйте позже.');
        }
    }

    async function sendAdminNotification(bookingData) {
        try {
            // Формируем красивое сообщение для админа
            const message = `
🔔 НОВОЕ БРОНИРОВАНИЕ!

🏕️ Юрта: ${bookingData.yurtName}
📅 Даты: ${bookingData.startDate} - ${bookingData.endDate}
💰 Сумма: ${bookingData.totalPrice.toLocaleString()} ₽

👤 Клиент:
Имя: ${bookingData.userName}
Телефон: ${bookingData.userPhone}
Email: ${bookingData.userEmail || 'не указан'}
Комментарий: ${bookingData.userComment || 'нет'}

🛒 Услуги:
${bookingData.servicesDetails.length ? bookingData.servicesDetails.map(s => `  • ${s.name} - ${s.price} ₽`).join('\n') : '  • Нет доп. услуг'}

👤 Telegram: ${bookingData.telegramUser}

⏰ Время: ${new Date().toLocaleString('ru-RU')}
            `;

            // Отправляем через Telegram Bot API
            const botToken = 'YOUR_BOT_TOKEN'; // Замените на токен вашего бота
            const adminChatId = ADMIN_ID; // ID администратора

            await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    chat_id: adminChatId,
                    text: message,
                    parse_mode: 'HTML'
                })
            });

            console.log('Уведомление админу отправлено');
        } catch (error) {
            console.error('Ошибка отправки уведомления админу:', error);
        }
    }

    // ===== СБРОС =====

    function resetForm() {
        state.selectedYurtId = null;
        state.startDate = null;
        state.endDate = null;
        state.selectedServices = {};
        state.bookedDates = [];

        stopCalendarAutoUpdate();

        renderYurts();
        renderCalendar();
        updateCart();
    }

    // ===== ИНИЦИАЛИЗАЦИЯ =====

    function init() {
        renderYurts();
        renderCalendar();
        renderServices();
        updateCart();

        // Обработчики навигации по месяцам
        dom.prevMonthBtn.addEventListener('click', () => {
            state.currentMonth.setMonth(state.currentMonth.getMonth() - 1);
            renderCalendar();
        });

        dom.nextMonthBtn.addEventListener('click', () => {
            state.currentMonth.setMonth(state.currentMonth.getMonth() + 1);
            renderCalendar();
        });

        dom.resetButton.addEventListener('click', resetForm);

        // Изменяем обработчик бронирования - сначала показываем форму
        dom.bookButton.addEventListener('click', () => {
            if (!state.selectedYurtId || !state.startDate) {
                tg.showAlert('Выберите юрту и дату заезда.');
                return;
            }
            showUserDataModal();
        });

        // Настройка Telegram
        tg.setHeaderColor('#363d25');
        tg.setBackgroundColor('#faf7f0');

        // Добавляем стили для формы
        addFormStyles();
    }

    function addFormStyles() {
        const style = document.createElement('style');
        style.textContent = `
            .user-data-form {
                padding: 20px;
            }

            .form-group {
                margin-bottom: 15px;
            }

            .form-group label {
                display: block;
                margin-bottom: 5px;
                color: var(--color-gold);
                font-weight: 500;
            }

            .form-input {
                width: 100%;
                padding: 12px;
                border: 2px solid var(--color-gold);
                border-radius: 12px;
                background: var(--color-bg-light);
                color: var(--color-white);
                font-size: 1rem;
            }

            .form-input:focus {
                outline: none;
                border-color: var(--color-white);
            }

            .booking-summary {
                background: var(--color-bg-light);
                padding: 15px;
                border-radius: 12px;
                margin: 20px 0;
                border: 1px solid var(--color-gold);
            }

            .booking-summary h4 {
                color: var(--color-gold);
                margin-bottom: 10px;
            }

            .modal-cart-item {
                display: flex;
                justify-content: space-between;
                padding: 8px 0;
                border-bottom: 1px solid rgba(229, 211, 176, 0.3);
                color: var(--color-white);
            }

            .summary-total {
                margin-top: 15px;
                padding-top: 10px;
                border-top: 2px solid var(--color-gold);
                font-size: 1.2rem;
                color: var(--color-gold);
                display: flex;
                justify-content: space-between;
            }

            .form-actions {
                display: flex;
                gap: 10px;
                margin-top: 20px;
            }

            .form-actions button {
                flex: 1;
            }

            textarea.form-input {
                resize: vertical;
                min-height: 80px;
            }
        `;
        document.head.appendChild(style);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();