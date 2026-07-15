import socket
import sys
from datetime import datetime

# تعيين الهدف (تقدر تبدلو بأي موقع أو IP)
target = "localhost"

print("-" * 50)
print(f"Scanning target: {target}")
print(f"Time started: {str(datetime.now())}")
print("-" * 50)

# فحص البورتات الأساسية المشهورة
ports = [21, 22, 80, 443, 3000, 8080]

for port in ports:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.5) # وقت الانتظار نصف ثانية
    result = s.connect_ex((target, port))
    if result == 0:
        print(f"Port {port}: OPEN")
    else:
        print(f"Port {port}: Closed")
    s.close()
