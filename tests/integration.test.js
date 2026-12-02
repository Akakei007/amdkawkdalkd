const {
  User,
  Category,
  Product,
  Order,
  OrderItem,
} = require("../src/models");

let skuCounter = 1;

const createUser = (overrides = {}) =>
  User.create({
    name: "Тестовый пользователь",
    email: `user${Date.now()}-${Math.random()}@example.com`,
    ...overrides,
  });

const createCategory = (overrides = {}) =>
  Category.create({
    name: `Категория ${Date.now()}-${Math.random()}`,
    slug: `category-${Date.now()}-${Math.random()}`,
    ...overrides,
  });

const createProduct = async (overrides = {}) => {
  const category = overrides.category || await createCategory();
  const productData = { ...overrides };
  delete productData.category;

  return Product.create({
    name: "Тестовый товар",
    sku: `SKU-${skuCounter++}`,
    price: 100,
    stock: 10,
    active: true,
    categoryId: category.id,
    ...productData,
  });
};

const createOrder = async (user, overrides = {}) =>
  Order.create({
    userId: user.id,
    ...overrides,
  });

const createOrderItem = (order, product, overrides = {}) =>
  OrderItem.create({
    orderId: order.id,
    productId: product.id,
    quantity: 1,
    unitPrice: product.price,
    ...overrides,
  });

describe("Уровень 1. Ограничения моделей", () => {
  test("1. Создаёт пользователя с валидными данными, возвращает id и роль customer по умолчанию", async () => {
    const user = await createUser({ name: "Иван", email: "ivan@example.com" });

    expect(user.id).toBeDefined();
    expect(user.role).toBe("customer");
  });

  test("2. Отклоняет создание пользователя с невалидным email", async () => {
    await expect(
      createUser({ email: "невалидный-email" }),
    ).rejects.toMatchObject({ name: "SequelizeValidationError" });
  });

  test("3. Отклоняет создание пользователя с дублирующимся email", async () => {
    await createUser({ email: "duplicate@example.com" });

    await expect(
      createUser({ email: "duplicate@example.com" }),
    ).rejects.toMatchObject({ name: "SequelizeUniqueConstraintError" });
  });

  test("4. Отклоняет дубликат slug и дубликат name категории", async () => {
    await createCategory({ name: "Электроника", slug: "electronics" });

    await expect(
      createCategory({ name: "Другая категория", slug: "electronics" }),
    ).rejects.toMatchObject({ name: "SequelizeUniqueConstraintError" });

    await expect(
      createCategory({ name: "Электроника", slug: "electronics-new" }),
    ).rejects.toMatchObject({ name: "SequelizeUniqueConstraintError" });
  });

  test("5. Отклоняет создание продукта с отрицательной ценой", async () => {
    const category = await createCategory();

    await expect(
      createProduct({ category, price: -10 }),
    ).rejects.toMatchObject({ name: "SequelizeValidationError" });
  });

  test("6. Отклоняет создание продукта с отрицательным stock", async () => {
    const category = await createCategory();

    await expect(
      createProduct({ category, stock: -5 }),
    ).rejects.toMatchObject({ name: "SequelizeValidationError" });
  });

  test("7. Создаёт продукт с валидной категорией и правильно связывает их", async () => {
    const category = await createCategory();
    const product = await createProduct({ category });

    expect(product.categoryId).toBe(category.id);
  });

  test("8. Отклоняет создание продукта с несуществующим categoryId", async () => {
    await expect(
      createProduct({ categoryId: 9999 }),
    ).rejects.toMatchObject({ name: "SequelizeForeignKeyConstraintError" });
  });

  test("9. Отклоняет создание OrderItem с quantity = 0", async () => {
    const user = await createUser();
    const order = await createOrder(user);
    const product = await createProduct();

    await expect(
      createOrderItem(order, product, { quantity: 0 }),
    ).rejects.toMatchObject({ name: "SequelizeValidationError" });
  });

  test("10. Отклоняет создание OrderItem с несуществующим productId", async () => {
    const user = await createUser();
    const order = await createOrder(user);

    await expect(
      OrderItem.create({
        orderId: order.id,
        productId: 9999,
        quantity: 1,
        unitPrice: 100,
      }),
    ).rejects.toMatchObject({ name: "SequelizeForeignKeyConstraintError" });
  });
});

describe("Уровень 2. Каскады (CASCADE)", () => {
  test("11. Удаление пользователя каскадно удаляет его заказы", async () => {
    const user = await createUser();
    await createOrder(user);
    await createOrder(user);

    await user.destroy();

    expect(await Order.count({ where: { userId: user.id } })).toBe(0);
  });

  test("12. Удаление пользователя каскадно удаляет заказы и их позиции", async () => {
    const user = await createUser();
    const order = await createOrder(user);
    const product = await createProduct();
    await createOrderItem(order, product);
    await createOrderItem(order, product, { quantity: 2 });

    await user.destroy();

    expect(await Order.count({ where: { userId: user.id } })).toBe(0);
    expect(await OrderItem.count({ where: { orderId: order.id } })).toBe(0);
  });

  test("13. Удаление заказа каскадно удаляет именно его позиции", async () => {
    const user = await createUser();
    const anotherUser = await createUser();
    const order = await createOrder(user);
    const anotherOrder = await createOrder(anotherUser);
    const product = await createProduct();

    await createOrderItem(order, product);
    await createOrderItem(order, product);
    await createOrderItem(order, product);
    await createOrderItem(anotherOrder, product);

    await order.destroy();

    expect(await OrderItem.count({ where: { orderId: order.id } })).toBe(0);
    expect(await OrderItem.count({ where: { orderId: anotherOrder.id } })).toBe(1);
  });

  test("14. Удаление пользователя не затрагивает товары и категории", async () => {
    const user = await createUser();
    await createOrder(user);
    const category = await createCategory();
    await createProduct({ category });

    const productsBefore = await Product.count();
    const categoriesBefore = await Category.count();

    await user.destroy();

    expect(await Product.count()).toBe(productsBefore);
    expect(await Category.count()).toBe(categoriesBefore);
  });

  test("15. Удаление заказа одного пользователя не затрагивает заказ другого", async () => {
    const user1 = await createUser();
    const user2 = await createUser();
    const order1 = await createOrder(user1);
    const order2 = await createOrder(user2);

    await order1.destroy();

    expect(await Order.count({ where: { userId: user1.id } })).toBe(0);
    expect(await Order.count({ where: { userId: user2.id } })).toBe(1);
    expect(await Order.findByPk(order2.id)).not.toBeNull();
  });
});

describe("Уровень 3. Ограничения RESTRICT", () => {
  test("16. Нельзя удалить категорию, в которой есть товары", async () => {
    const category = await createCategory();
    await createProduct({ category });

    await expect(category.destroy()).rejects.toMatchObject({
      name: "SequelizeForeignKeyConstraintError",
    });
  });

  test("17. Можно удалить категорию после удаления всех её товаров", async () => {
    const category = await createCategory();
    const product = await createProduct({ category });

    await product.destroy();
    await category.destroy();

    expect(await Category.count({ where: { id: category.id } })).toBe(0);
  });

  test("18. Нельзя удалить товар, который присутствует в заказе", async () => {
    const user = await createUser();
    const order = await createOrder(user);
    const product = await createProduct();
    await createOrderItem(order, product);

    await expect(product.destroy()).rejects.toMatchObject({
      name: "SequelizeForeignKeyConstraintError",
    });
  });

  test("19. Можно удалить товар, который не входит ни в один заказ", async () => {
    const product = await createProduct();

    await product.destroy();

    expect(await Product.count({ where: { id: product.id } })).toBe(0);
  });

  test("20. Удаление заказа снимает RESTRICT с товара", async () => {
    const user = await createUser();
    const order = await createOrder(user);
    const product = await createProduct();
    await createOrderItem(order, product);

    await order.destroy();
    await product.destroy();

    expect(await Product.count({ where: { id: product.id } })).toBe(0);
  });
});

describe("Уровень 4. Ассоциации и агрегаты", () => {
  test("21. Order.findAll с include items и product возвращает полную структуру заказа", async () => {
    const user = await createUser();
    const order = await createOrder(user);
    const product = await createProduct({ name: "Ноутбук" });
    await createOrderItem(order, product, { quantity: 3 });

    const orders = await Order.findAll({
      where: { id: order.id },
      include: [
        {
          model: OrderItem,
          as: "items",
          include: [{ model: Product, as: "product" }],
        },
      ],
    });

    expect(orders[0].items[0].product.name).toBe("Ноутбук");
    expect(orders[0].items[0].quantity).toBe(3);
  });

  test("22. User.findByPk с include orders и вложенными items возвращает все заказы пользователя", async () => {
    const user = await createUser();
    const order1 = await createOrder(user);
    const order2 = await createOrder(user);
    const product = await createProduct();

    await createOrderItem(order1, product);
    await createOrderItem(order2, product);

    const foundUser = await User.findByPk(user.id, {
      include: [
        {
          model: Order,
          as: "orders",
          include: [{ model: OrderItem, as: "items" }],
        },
      ],
    });

    expect(foundUser.orders).toHaveLength(2);
    expect(foundUser.orders[0].items.length).toBeGreaterThan(0);
  });

  test("23. Product.findAll с include category и where по slug возвращает товары только этой категории", async () => {
    const category1 = await createCategory({ name: "Книги", slug: "books" });
    const category2 = await createCategory({ name: "Игрушки", slug: "toys" });
    await createProduct({ category: category1, name: "Роман" });
    await createProduct({ category: category1, name: "Словарь" });
    await createProduct({ category: category2, name: "Конструктор" });

    const products = await Product.findAll({
      include: [
        {
          model: Category,
          as: "category",
          where: { slug: "books" },
        },
      ],
    });

    expect(products).toHaveLength(2);
    expect(products.every((product) => product.category.slug === "books")).toBe(true);
  });

  test("24. Product.findAll с active: false возвращает только неактивные товары", async () => {
    const category = await createCategory();
    await createProduct({ category, name: "Активный товар", active: true });
    const inactiveProduct = await createProduct({
      category,
      name: "Неактивный товар",
      active: false,
    });

    const products = await Product.findAll({ where: { active: false } });

    expect(products).toHaveLength(1);
    expect(products[0].id).toBe(inactiveProduct.id);
    expect(products.every((product) => product.active === false)).toBe(true);
  });
});
