const {
  User,
  Category,
  Product,
  Order,
  OrderItem,
  sequelize,
} = require("../src/models");

beforeAll(async () => {
  // Создать таблицы тестовой базы данных перед запуском тестов.
  await sequelize.sync({ force: true });
});

afterEach(async () => {
  // Удалять записи в порядке от зависимых таблиц к родительским.
  await OrderItem.destroy({ where: {} });
  await Order.destroy({ where: {} });
  await Product.destroy({ where: {} });
  await Category.destroy({ where: {} });
  await User.destroy({ where: {} });
});

afterAll(async () => {
  // Закрыть соединение с тестовой базой данных.
  await sequelize.close();
});
