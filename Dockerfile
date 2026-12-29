FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql
COPY banco/ /var/www/banco/
COPY public/ /var/www/html/
RUN printf "ServerName localhost\nDirectoryIndex index.php index.html\n" > /etc/apache2/conf-enabled/nexo.conf
CMD ["sh", "-c", "PORT=\"${PORT:-80}\"; sed -ri \"s/^Listen .*/Listen 0.0.0.0:${PORT}/\" /etc/apache2/ports.conf && sed -ri \"s/<VirtualHost [*]:[0-9]+>/<VirtualHost *:${PORT}>/\" /etc/apache2/sites-available/000-default.conf && exec apache2-foreground"]
